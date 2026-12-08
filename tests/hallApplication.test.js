import test from 'node:test';
import assert from 'node:assert/strict';

import { validateApplicationDocumentFile } from '../server/services/fileValidationService.js';
import {
  evaluateApplicationEligibility,
  getRequiredDocumentsForCycle
} from '../server/services/eligibilityService.js';
import { generateAcknowledgementSlipPdf } from '../server/services/pdfService.js';
import { computeAndPersistMeritScoreInTx } from '../server/services/meritScoringService.js';

const COMPLETE_PROFILE = {
  name: 'Md. Rafiul Islam',
  dateOfBirth: '2002-05-14',
  gender: 'male',
  bloodGroup: 'O+',
  nidOrBirthReg: '19992612345678901',
  nationality: 'Bangladeshi',
  department: 'CSE',
  program: 'B.Sc. in Computer Science & Engineering',
  batch: '61',
  semester: 9,
  cgpa: 3.88,
  phone: '+8801711000001',
  email: 'rafiul221-15-5001@diu.edu.bd',
  emergencyContactName: 'Md. Nazrul Islam',
  emergencyContactPhone: '+8801712000001',
  guardianName: 'Md. Nazrul Islam',
  guardianRelationship: 'Father',
  guardianPhone: '+8801712000001',
  guardianAddress: 'House 12, Shaheb Bazar, Rajshahi',
  homeDivision: 'Rajshahi',
  homeDistrict: 'Rajshahi',
  homeUpazila: 'Boalia',
  postOffice: 'Ghoramara',
  postalCode: '6100',
  address: 'House 12, Shaheb Bazar, Rajshahi',
  status: 'active'
};

const COMPLETE_PROFILE_DOCS = [
  { docType: 'profile_photo' },
  { docType: 'student_id_card' },
  { docType: 'nid_or_birth_cert' }
];

test('validateApplicationDocumentFile checks extension, MIME type, size, and magic bytes', () => {
  const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj');
  const fakePdf = Buffer.from('not-a-pdf-file');
  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  assert.equal(
    validateApplicationDocumentFile({ fileName: 'id.pdf', mimeType: 'application/pdf', buffer: validPdf }).valid,
    true
  );
  assert.equal(
    validateApplicationDocumentFile({ fileName: 'id.pdf', mimeType: 'application/pdf', buffer: fakePdf }).valid,
    false
  );
  assert.equal(
    validateApplicationDocumentFile({ fileName: 'photo.png', mimeType: 'image/png', buffer: validPng }).valid,
    true
  );
  assert.equal(
    validateApplicationDocumentFile({ fileName: 'bad.exe', mimeType: 'application/x-msdownload', buffer: validPdf }).valid,
    false
  );
});

test('evaluateApplicationEligibility enforces cycle window, 100% profile, CGPA, hall gender, and cycle docs', () => {
  const cycle = {
    name: 'Spring 2027',
    status: 'open',
    close_at: new Date(Date.now() + 86400000).toISOString(),
    rules_config: {
      min_cgpa: 2.5,
      required_documents: ['id_card', 'admission_proof', 'photograph']
    }
  };
  const halls = [{ id: 'h-male', name: 'YKSG-1', gender_type: 'male' }];

  const ok = evaluateApplicationEligibility({
    cycle,
    studentProfile: COMPLETE_PROFILE,
    profileDocuments: COMPLETE_PROFILE_DOCS,
    application: {
      hallPreferences: [{ priority: 1, hallId: 'h-male' }],
      specialCategory: 'none'
    },
    applicationDocuments: [
      { doc_type: 'id_card' },
      { doc_type: 'admission_proof' },
      { doc_type: 'photograph' }
    ],
    halls
  });
  assert.equal(ok.eligible, true);
  assert.equal(ok.reasons.length, 0);

  // Financial hardship requires income_certificate
  const reqDocs = getRequiredDocumentsForCycle(cycle.rules_config, 'financial_hardship');
  assert.ok(reqDocs.includes('income_certificate'));

  const missingDocCheck = evaluateApplicationEligibility({
    cycle,
    studentProfile: { ...COMPLETE_PROFILE, cgpa: 2.1, department: '' },
    profileDocuments: [],
    application: {
      hallPreferences: [{ priority: 1, hallId: 'h-male' }],
      specialCategory: 'financial_hardship'
    },
    applicationDocuments: [{ doc_type: 'id_card' }],
    halls
  });
  assert.equal(missingDocCheck.eligible, false);
  assert.ok(missingDocCheck.reasons.some((r) => r.includes('100% complete')));
  assert.ok(missingDocCheck.reasons.some((r) => r.includes('below the cycle minimum')));
  assert.ok(missingDocCheck.reasons.some((r) => r.includes('Missing mandatory cycle document')));
});

test('generateAcknowledgementSlipPdf produces a valid PDF buffer', async () => {
  const pdf = await generateAcknowledgementSlipPdf({
    appNumber: 'APP-SPRING20-01001',
    status: 'submitted',
    submissionDate: '2026-12-07 20:50',
    cycleName: 'Spring 2027 Residential Seat Allocation',
    studentName: 'Md. Rafiul Islam',
    studentId: '221-15-5001',
    deptShort: 'CSE',
    batch: '61',
    semester: '9',
    cgpa: 3.88,
    roomType: 'quad',
    specialCategory: 'none',
    hallPreferences: [{ priority: 1, hallName: 'Younus Khan Scholars Garden 1', roomType: 'quad' }],
    documents: [{ docType: 'id_card', verificationStatus: 'pending', mimeType: 'application/pdf' }]
  });

  assert.ok(Buffer.isBuffer(pdf));
  assert.ok(pdf.length > 500);
  assert.equal(pdf.subarray(0, 4).toString('ascii'), '%PDF');
});

test('computeAndPersistMeritScoreInTx persists optional co_curricular breakdown alongside core criteria', async () => {
  const insertedBreakdowns = [];
  const mockClient = {
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (normalized.startsWith('SELECT app.id, app.cycle_id')) {
        return {
          rows: [
            {
              id: 'app-1',
              cycle_id: 'cycle-1',
              student_id: 'stu-1',
              special_category: 'none',
              co_curricular_level: 'club_executive',
              co_curricular_details: 'CPC Executive',
              cgpa: 3.8,
              distance_km: 125,
              income_band: '15k_30k',
              semester: 6
            }
          ]
        };
      }
      if (normalized.startsWith('SELECT criterion, weight FROM scoring_rules')) {
        return {
          rows: [
            { criterion: 'academic_cgpa', weight: 40 },
            { criterion: 'home_distance', weight: 25 },
            { criterion: 'financial_need', weight: 20 },
            { criterion: 'semester_seniority', weight: 5 },
            { criterion: 'co_curricular', weight: 10 }
          ]
        };
      }
      if (normalized.startsWith('INSERT INTO score_breakdowns')) {
        insertedBreakdowns.push(params);
        return { rows: [] };
      }
      return { rows: [] };
    }
  };

  const result = await computeAndPersistMeritScoreInTx(mockClient, 'app-1');
  assert.ok(result.totalScore > 0);
  const coRow = insertedBreakdowns.find((p) => p[1] === 'co_curricular');
  assert.ok(coRow, 'Expected co_curricular score breakdown row');
  assert.equal(coRow[2], 'club_executive');
  assert.equal(coRow[3], 70);
  assert.equal(coRow[5], 7);
});
