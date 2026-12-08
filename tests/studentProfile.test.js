import test from 'node:test';
import assert from 'node:assert/strict';

import {
  validateProfileInput,
  validateDocumentUpload,
  computeProfileCompleteness,
  ACADEMIC_FIELDS
} from '../shared/profileValidation.js';
import {
  getDivisions,
  getDistrictsByDivision,
  getUpazilasByDistrict
} from '../shared/bdLocations.js';
import { categorizeDistance } from '../server/services/distanceService.js';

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
  address: 'House 12, Shaheb Bazar, Rajshahi'
};

const COMPLETE_DOCS = [
  { docType: 'profile_photo' },
  { docType: 'student_id_card' },
  { docType: 'nid_or_birth_cert' }
];

test('validateProfileInput enforces CGPA range, semester bounds, and gender values', () => {
  assert.equal(validateProfileInput({ cgpa: 3.85, semester: 8, batch: '61', gender: 'male' }).valid, true);
  assert.equal(validateProfileInput({ cgpa: 4.5 }).valid, false);
  assert.equal(validateProfileInput({ cgpa: -0.2 }).valid, false);
  assert.equal(validateProfileInput({ semester: 17 }).valid, false);
  assert.equal(validateProfileInput({ gender: 'invalid' }).valid, false);
});

test('validateDocumentUpload enforces MIME types and file size limits', () => {
  assert.equal(
    validateDocumentUpload({ docType: 'profile_photo', mimeType: 'image/jpeg', sizeBytes: 500_000 }).valid,
    true
  );
  assert.equal(
    validateDocumentUpload({ docType: 'profile_photo', mimeType: 'application/pdf', sizeBytes: 500_000 }).valid,
    false
  );
  assert.equal(
    validateDocumentUpload({ docType: 'profile_photo', mimeType: 'image/png', sizeBytes: 5 * 1024 * 1024 }).valid,
    false
  );
  assert.equal(
    validateDocumentUpload({ docType: 'profile_photo', mimeType: 'image/webp', sizeBytes: 1_000_000 }).valid,
    true
  );
  assert.equal(
    validateDocumentUpload({ docType: 'student_id_card', mimeType: 'application/pdf', sizeBytes: 1_000_000 }).valid,
    false
  );
});

test('computeProfileCompleteness returns 100% only when all mandatory fields and documents are present', () => {
  const full = computeProfileCompleteness(COMPLETE_PROFILE, COMPLETE_DOCS);
  assert.equal(full.percentage, 100);
  assert.equal(full.isComplete, true);
  assert.equal(full.missingFields.length, 0);

  const fullNoDocs = computeProfileCompleteness(COMPLETE_PROFILE, []);
  assert.equal(fullNoDocs.percentage, 100);
  assert.equal(fullNoDocs.isComplete, true);

  const partial = computeProfileCompleteness(
    { ...COMPLETE_PROFILE, department: '', batch: '' },
    []
  );
  assert.equal(partial.isComplete, false);
  assert.ok(partial.percentage < 100);
  assert.equal(partial.missingFields.length, 2); // department, batch
});

test('BD cascading locations and FR-PROF-04 distance categories (<20, 20-50, >50 km) work accurately', () => {
  assert.ok(getDivisions().includes('Dhaka'));
  assert.ok(getDistrictsByDivision('Dhaka').includes('Dhaka'));
  assert.ok(getUpazilasByDistrict('Dhaka', 'Dhaka').includes('Savar'));

  assert.equal(categorizeDistance(12.4), 'Inside Dhaka');
  assert.equal(categorizeDistance(20), 'Near Dhaka');
  assert.equal(categorizeDistance(50), 'Near Dhaka');
  assert.equal(categorizeDistance(50.1), 'Outside Dhaka');
});

test('ACADEMIC_FIELDS covers all lockable academic attributes for FR-PROF-02', () => {
  assert.deepEqual(ACADEMIC_FIELDS, ['department', 'program', 'batch', 'semester', 'cgpa']);
});
