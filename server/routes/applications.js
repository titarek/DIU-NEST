import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query, parseJson, withTransaction } from '../db.js';
import {
  asyncHandler,
  requireAuth,
  optionalAuth,
  recordAuditLog
} from '../middleware/auth.js';
import {
  transitionApplicationStatus,
  transitionApplicationStatusInTx,
  allocateSeatTransactional,
  assertPaidTrimesterForAllocation
} from '../repositories/index.js';
import { findUserById, mapUserRowToFrontend } from '../repositories/userRepo.js';
import { computeSha256 } from '../services/fraudDetectionService.js';
import { validateApplicationDocumentFile } from '../services/fileValidationService.js';
import {
  evaluateApplicationEligibility,
  getRequiredDocumentsForCycle
} from '../services/eligibilityService.js';
import { generateAcknowledgementSlipPdf } from '../services/pdfService.js';
import { computeAndPersistMeritScoreInTx } from '../services/meritScoringService.js';
import { isWithinApplicationWindow } from '../services/cycleValidationService.js';
import { isOfferExpired, promoteWaitlistForHall } from '../services/offerExpiryService.js';
import {
  isAutoBookOnApprovalEnabled,
  tryAutoBookSeatForApplication,
  autoBookApprovedApplications
} from '../services/autoSeatBookingService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOAD_ROOT = path.resolve(__dirname, '../uploads/student-docs');
const ADMIN_ROLES = ['super_admin', 'provost', 'verification_officer', 'warden', 'hall_admin', 'accounts_officer'];

const router = Router();

const APPLICATION_SELECT_SQL = `
  SELECT
    app.*,
    u.university_id,
    u.full_name AS student_name,
    u.email AS student_email,
    sp.department,
    sp.batch,
    sp.semester,
    sp.cgpa,
    sp.gender,
    sp.home_district,
    sp.distance_km,
    sp.income_band,
    ac.name AS cycle_name,
    ac.academic_term,
    ac.close_at AS cycle_close_at,
    ac.rules_config AS cycle_rules_config,
    ph.name AS preferred_hall_name,
    al.id AS allocation_id,
    al.status AS allocation_status,
    al.offered_at,
    al.offer_expires_at,
    al.check_in_date,
    al.check_out_date,
    s.id AS seat_id,
    s.seat_no,
    rm.room_no,
    rm.floor_no,
    ah.id AS allocated_hall_id,
    ah.name AS allocated_hall_name
  FROM applications app
  INNER JOIN users u ON u.id = app.student_id
  LEFT JOIN student_profiles sp ON sp.user_id = u.id
  LEFT JOIN application_cycles ac ON ac.id = app.cycle_id
  LEFT JOIN halls ph ON ph.id = app.preferred_hall_id
  LEFT JOIN allocations al ON al.application_id = app.id
    AND al.status IN ('offered', 'accepted', 'allocated', 'checked_in')
  LEFT JOIN seats s ON s.id = al.seat_id
  LEFT JOIN rooms rm ON rm.id = s.room_id
  LEFT JOIN halls ah ON ah.id = rm.hall_id
`;

function mapApplicationRow(r, docs = [], history = [], breakdowns = []) {
  const parsedPrefs = parseJson(r.hall_preferences);
  const hallPreferences =
    Array.isArray(parsedPrefs) && parsedPrefs.length > 0
      ? parsedPrefs
      : r.preferred_hall_id
        ? [{ priority: 1, hallId: r.preferred_hall_id, hallName: r.preferred_hall_name, roomType: r.room_type }]
        : [];

  const cycleRules = parseJson(r.cycle_rules_config) || {};
  const deadlineNotPassed = !r.cycle_close_at || new Date(r.cycle_close_at).getTime() >= Date.now();
  const canModifySubmitted = r.status === 'submitted' && deadlineNotPassed;

  return {
    id: r.id,
    appNumber: r.application_no,
    cycleId: r.cycle_id,
    cycleName: r.cycle_name || 'Residential Seat Allocation',
    academicTerm: r.academic_term,
    cycleCloseAt: r.cycle_close_at,
    requiredDocuments: getRequiredDocumentsForCycle(cycleRules, r.special_category || 'none'),
    studentUserId: r.student_id,
    studentId: r.university_id,
    studentName: r.student_name,
    gender: r.gender,
    department: r.department,
    deptShort: r.department,
    batch: r.batch,
    cgpa: r.cgpa != null ? Number(r.cgpa) : null,
    semester: r.semester ? `${r.semester}` : null,
    homeDistrict: r.home_district,
    distanceKm: r.distance_km != null ? Number(r.distance_km) : null,
    submissionDate: r.submitted_at ? new Date(r.submitted_at).toISOString().substring(0, 16) : null,
    status: r.status,
    roomType: r.room_type,
    preferredHallId: r.preferred_hall_id,
    hallPreferences,
    specialCategory: r.special_category || 'none',
    specialCategoryNotes: r.special_category_notes || '',
    coCurricularLevel: r.co_curricular_level || 'none',
    coCurricularDetails: r.co_curricular_details || '',
    canEdit: r.status === 'draft' || canModifySubmitted,
    canWithdraw: canModifySubmitted,
    documents: docs.map((d) => ({
      id: d.id,
      docType: d.doc_type,
      mimeType: d.mime_type,
      sizeBytes: d.size_bytes,
      verificationStatus: d.verification_status,
      remarks: d.remarks,
      version: d.version,
      uploadedAt: d.uploaded_at
    })),
    timeline: history.map((h) => ({
      id: h.id,
      status: h.to_status,
      fromStatus: h.from_status,
      timestamp: h.created_at ? new Date(h.created_at).toISOString().replace('T', ' ').substring(0, 16) : '',
      actor: h.actor_name || h.actor_role || 'System',
      remarks: h.remarks
    })),
    meritScore:
      r.total_score != null
        ? {
            totalScore: Number(r.total_score),
            rank: r.rank,
            cgpaScore: Number(breakdowns.find((b) => b.criterion === 'academic_cgpa')?.weighted_score ?? 0),
            distanceScore: Number(breakdowns.find((b) => b.criterion === 'home_distance')?.weighted_score ?? 0),
            financialNeedScore: Number(breakdowns.find((b) => b.criterion === 'financial_need')?.weighted_score ?? 0),
            extracurricularScore: Number(
              breakdowns.find((b) => b.criterion === 'co_curricular')?.weighted_score ??
                breakdowns.find((b) => b.criterion === 'semester_seniority')?.weighted_score ??
                0
            ),
            quotaBonus: 0
          }
        : null,
    seatOffer: r.allocation_id
      ? {
          allocationId: r.allocation_id,
          hallId: r.allocated_hall_id,
          hallName: r.allocated_hall_name,
          roomNumber: r.room_no,
          floorNumber: r.floor_no,
          seatNo: r.seat_no,
          status: r.allocation_status,
          offeredAt: r.offered_at,
          expiresAt: r.offer_expires_at,
          checkInDate: r.check_in_date,
          checkOutDate: r.check_out_date
        }
      : null
  };
}

async function fetchHydratedApplicationById(id) {
  const [{ rows }, { rows: docs }, { rows: history }, { rows: breakdowns }] = await Promise.all([
    query(`${APPLICATION_SELECT_SQL} WHERE app.id = $1::uuid`, [id]),
    query('SELECT * FROM application_documents WHERE application_id = $1::uuid ORDER BY uploaded_at ASC', [id]),
    query(
      `SELECT ash.*, u.full_name AS actor_name
       FROM application_status_history ash
       LEFT JOIN users u ON u.id = ash.changed_by
       WHERE ash.application_id = $1::uuid
       ORDER BY ash.created_at ASC, ash.id ASC`,
      [id]
    ),
    query('SELECT * FROM score_breakdowns WHERE application_id = $1::uuid', [id])
  ]);
  if (rows.length === 0) return null;
  return mapApplicationRow(rows[0], docs, history, breakdowns);
}

router.get(
  '/',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { studentId } = req.query;
    const { rows } = await query(
      `${APPLICATION_SELECT_SQL} ORDER BY app.submitted_at DESC NULLS LAST, app.created_at DESC`
    );

    const appIds = rows.map((r) => r.id);
    const docsByApp = new Map();
    const historyByApp = new Map();
    const breakdownsByApp = new Map();

    if (appIds.length > 0) {
      const [{ rows: allDocs }, { rows: allHistory }, { rows: allBreakdowns }] = await Promise.all([
        query('SELECT * FROM application_documents WHERE application_id = ANY($1::uuid[])', [appIds]),
        query(
          `SELECT ash.*, u.full_name AS actor_name
           FROM application_status_history ash
           LEFT JOIN users u ON u.id = ash.changed_by
           WHERE ash.application_id = ANY($1::uuid[])
           ORDER BY ash.created_at ASC, ash.id ASC`,
          [appIds]
        ),
        query('SELECT * FROM score_breakdowns WHERE application_id = ANY($1::uuid[])', [appIds])
      ]);
      for (const d of allDocs) {
        if (!docsByApp.has(d.application_id)) docsByApp.set(d.application_id, []);
        docsByApp.get(d.application_id).push(d);
      }
      for (const h of allHistory) {
        if (!historyByApp.has(h.application_id)) historyByApp.set(h.application_id, []);
        historyByApp.get(h.application_id).push(h);
      }
      for (const b of allBreakdowns) {
        if (!breakdownsByApp.has(b.application_id)) breakdownsByApp.set(b.application_id, []);
        breakdownsByApp.get(b.application_id).push(b);
      }
    }

    let applications = rows.map((r) =>
      mapApplicationRow(r, docsByApp.get(r.id) || [], historyByApp.get(r.id) || [], breakdownsByApp.get(r.id) || [])
    );

    if (studentId) {
      applications = applications.filter((a) => a.studentId === studentId);
    }

    res.json({ applications });
  })
);

// ============================================================================
// FR-APP-01 & FR-APP-04: Start or Resume Draft Application
// ============================================================================
router.post(
  '/draft',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rows: cycleRows } = await query(
      "SELECT * FROM application_cycles WHERE status = 'open' ORDER BY open_at DESC LIMIT 1"
    );
    if (cycleRows.length === 0) {
      return res.status(400).json({ error: 'No open application cycle is currently accepting applications.' });
    }
    const cycle = cycleRows[0];
    const windowCheck = isWithinApplicationWindow(cycle);
    if (!windowCheck.allowed) {
      return res.status(400).json({ error: windowCheck.reason });
    }

    // Check for existing active application in this cycle (FR-APP-04)
    const { rows: existing } = await query(
      `SELECT id, status
       FROM applications
       WHERE cycle_id = $1::uuid
         AND student_id = $2::uuid
         AND status NOT IN ('rejected_ineligible', 'offer_expired_declined')
       LIMIT 1`,
      [cycle.id, req.user.id]
    );

    if (existing.length > 0) {
      const hydrated = await fetchHydratedApplicationById(existing[0].id);
      return res.status(200).json({ application: hydrated, resumed: true });
    }

    const draftNumber = `DRAFT-${Date.now().toString().slice(-8)}`;
    const appId = await withTransaction(async (client) => {
      const { rows: inserted } = await client.query(
        `INSERT INTO applications (
           application_no, cycle_id, student_id, room_type, status
         ) VALUES ($1, $2::uuid, $3::uuid, 'quad', 'draft')
         RETURNING id`,
        [draftNumber, cycle.id, req.user.id]
      );
      const id = inserted[0].id;
      await client.query(
        `INSERT INTO application_status_history (
           application_id, from_status, to_status, changed_by, actor_role, remarks
         ) VALUES ($1::uuid, NULL, 'draft', $2::uuid, $3, 'Draft application created')`,
        [id, req.user.id, req.user.role]
      );
      return id;
    });

    const application = await fetchHydratedApplicationById(appId);
    return res.status(201).json({ application, resumed: false });
  })
);

// ============================================================================
// FR-APP-02: Save Draft Preferences & Special-Category Claims
// ============================================================================
router.put(
  '/:id/draft',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const {
      hallPreferences = [],
      roomType = 'quad',
      specialCategory = 'none',
      specialCategoryNotes = '',
      coCurricularLevel = 'none',
      coCurricularDetails = ''
    } = req.body || {};

    const { rows: appRows } = await query(
      'SELECT * FROM applications WHERE id = $1::uuid AND student_id = $2::uuid LIMIT 1',
      [id, req.user.id]
    );
    if (appRows.length === 0) {
      return res.status(404).json({ error: 'Draft application not found.' });
    }
    if (appRows[0].status !== 'draft') {
      return res.status(400).json({ error: 'Only draft applications can be saved with this endpoint.' });
    }

    const validRoomTypes = ['triple', 'quad', 'dormitory'];
    const safeRoomType = validRoomTypes.includes(String(roomType).toLowerCase())
      ? String(roomType).toLowerCase()
      : 'quad';
    const primaryHallId = hallPreferences?.[0]?.hallId || null;

    const validCoCurricular = ['none', 'club_member', 'club_executive', 'university_team', 'national_award'];
    const safeCoCurricularLevel = validCoCurricular.includes(String(coCurricularLevel))
      ? String(coCurricularLevel)
      : 'none';

    await query(
      `UPDATE applications
       SET preferred_hall_id = $1::uuid,
           hall_preferences = $2::jsonb,
           room_type = $3::room_type_enum,
           special_category = $4,
           special_category_notes = $5,
           co_curricular_level = $6,
           co_curricular_details = $7,
           updated_at = NOW()
       WHERE id = $8::uuid`,
      [
        primaryHallId,
        JSON.stringify(hallPreferences),
        safeRoomType,
        specialCategory,
        specialCategoryNotes || null,
        safeCoCurricularLevel,
        coCurricularDetails?.trim() || null,
        id
      ]
    );

    const application = await fetchHydratedApplicationById(id);
    return res.json({ application });
  })
);

// ============================================================================
// FR-APP-03: Cycle-Defined Mandatory Document Uploads (PDF/JPG/PNG + Magic Bytes)
// ============================================================================
router.post(
  '/:id/documents',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { docType, fileName, mimeType, dataBase64 } = req.body || {};

    const { rows: appRows } = await query(
      'SELECT * FROM applications WHERE id = $1::uuid AND student_id = $2::uuid LIMIT 1',
      [id, req.user.id]
    );
    if (appRows.length === 0) {
      return res.status(404).json({ error: 'Application not found.' });
    }
    if (!['draft', 'submitted', 'correction_required'].includes(appRows[0].status)) {
      return res.status(400).json({ error: 'Documents cannot be modified at this application stage.' });
    }

    const validDocTypes = ['id_card', 'admission_proof', 'income_certificate', 'photograph', 'other'];
    if (!validDocTypes.includes(docType)) {
      return res.status(400).json({ error: `Invalid document type '${docType}'.` });
    }
    if (!dataBase64 || typeof dataBase64 !== 'string') {
      return res.status(400).json({ error: 'File content (dataBase64) is required.' });
    }

    const base64Payload = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
    const buffer = Buffer.from(base64Payload, 'base64');

    const validation = validateApplicationDocumentFile({ fileName, mimeType, buffer });
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }

    const ext = mimeType === 'application/pdf' ? 'pdf' : mimeType === 'image/png' ? 'png' : 'jpg';
    const userDir = path.join(UPLOAD_ROOT, req.user.id, 'apps', id);
    fs.mkdirSync(userDir, { recursive: true });
    const fileKey = path.join(req.user.id, 'apps', id, `${docType}.${ext}`);
    fs.writeFileSync(path.join(UPLOAD_ROOT, fileKey), buffer);
    const sha256Hash = computeSha256(buffer);

    await withTransaction(async (client) => {
      await client.query(
        'DELETE FROM application_documents WHERE application_id = $1::uuid AND doc_type = $2::document_type',
        [id, docType]
      );
      await client.query(
        `INSERT INTO application_documents (
           application_id, doc_type, file_key, mime_type, size_bytes, sha256_hash, verification_status
         ) VALUES ($1::uuid, $2::document_type, $3, $4, $5, $6, 'pending')`,
        [id, docType, fileKey, mimeType, buffer.length, sha256Hash]
      );
    });

    const application = await fetchHydratedApplicationById(id);
    return res.status(201).json({ application });
  })
);

router.delete(
  '/:id/documents/:docId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id, docId } = req.params;
    const { rows: appRows } = await query(
      'SELECT status FROM applications WHERE id = $1::uuid AND student_id = $2::uuid LIMIT 1',
      [id, req.user.id]
    );
    if (appRows.length === 0) return res.status(404).json({ error: 'Application not found.' });
    if (appRows[0].status !== 'draft') {
      return res.status(400).json({ error: 'Documents can only be removed from draft applications.' });
    }

    await query(
      'DELETE FROM application_documents WHERE id = $1::uuid AND application_id = $2::uuid',
      [docId, id]
    );
    const application = await fetchHydratedApplicationById(id);
    return res.json({ application });
  })
);

// ============================================================================
// FR-APP-05 & FR-APP-06: Submit Draft (Eligibility + Atomic App Number)
// ============================================================================
async function assignBalancedVerifierInTx(client, applicationId, { excludeVerifierId = null } = {}) {
  const { rows: verifiers } = await client.query(
    `SELECT u.id, u.full_name,
            COUNT(a.id) FILTER (WHERE a.status IN ('submitted', 'under_verification', 'correction_required'))::int AS active_load,
            MAX(a.assigned_at) AS last_assigned_at
     FROM users u
     INNER JOIN user_roles ur ON ur.user_id = u.id
     INNER JOIN roles r ON r.id = ur.role_id
     LEFT JOIN applications a ON a.assigned_verifier_id = u.id
     WHERE u.status = 'active'
       AND r.name IN ('verification_officer', 'hall_admin', 'provost', 'super_admin')
     GROUP BY u.id, u.full_name, r.name
     ORDER BY
       CASE WHEN r.name = 'verification_officer' THEN 0 ELSE 1 END ASC,
       CASE WHEN $1::uuid IS NOT NULL AND u.id = $1::uuid THEN 1 ELSE 0 END ASC,
       active_load ASC,
       last_assigned_at ASC NULLS FIRST,
       u.id ASC
     LIMIT 1`,
    [excludeVerifierId]
  );
  if (verifiers.length === 0) return null;
  const chosen = verifiers[0];
  await client.query(
    `UPDATE applications
     SET assigned_verifier_id = $1::uuid,
         assigned_at = NOW(),
         updated_at = NOW()
     WHERE id = $2::uuid`,
    [chosen.id, applicationId]
  );
  return chosen;
}

router.post(
  '/:id/submit',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { rows: appRows } = await query(
      'SELECT * FROM applications WHERE id = $1::uuid AND student_id = $2::uuid LIMIT 1',
      [id, req.user.id]
    );
    if (appRows.length === 0) {
      return res.status(404).json({ error: 'Draft application not found.' });
    }
    const app = appRows[0];
    if (app.status !== 'draft') {
      return res.status(400).json({ error: `Application is already '${app.status}'.` });
    }

    const [
      { rows: cycleRows },
      studentRow,
      { rows: profileDocs },
      { rows: appDocs },
      { rows: hallRows },
      { rows: activeAllocRows }
    ] = await Promise.all([
      query('SELECT * FROM application_cycles WHERE id = $1::uuid', [app.cycle_id]),
      findUserById(req.user.id),
      query('SELECT doc_type FROM student_documents WHERE user_id = $1::uuid', [req.user.id]),
      query('SELECT * FROM application_documents WHERE application_id = $1::uuid', [id]),
      query('SELECT id, name, gender_type FROM halls'),
      query(
        `SELECT al.id FROM allocations al
         INNER JOIN applications a2 ON a2.id = al.application_id
         WHERE a2.student_id = $1::uuid
           AND al.status IN ('offered', 'accepted', 'allocated', 'checked_in')
         LIMIT 1`,
        [req.user.id]
      )
    ]);

    const cycle = cycleRows[0];
    const windowCheck = isWithinApplicationWindow(cycle);
    if (!windowCheck.allowed) {
      return res.status(400).json({ error: windowCheck.reason });
    }
    const studentProfile = studentRow ? mapUserRowToFrontend(studentRow) : null;
    const eligibility = evaluateApplicationEligibility({
      cycle,
      studentProfile,
      profileDocuments: profileDocs,
      application: {
        preferredHallId: app.preferred_hall_id,
        hallPreferences: parseJson(app.hall_preferences) || [],
        specialCategory: app.special_category
      },
      applicationDocuments: appDocs,
      halls: hallRows,
      hasActiveAllocation: activeAllocRows.length > 0
    });

    if (!eligibility.eligible) {
      return res.status(422).json({
        error: eligibility.reasons[0],
        reasons: eligibility.reasons,
        completeness: eligibility.completeness,
        missingDocuments: eligibility.missingDocuments
      });
    }

    const cycleCode = String(cycle?.academic_term || '2027')
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 8);

    await withTransaction(async (client) => {
      const { rows: seqRows } = await client.query("SELECT nextval('app_number_seq') AS seq");
      const appNumber = `APP-${cycleCode}-${String(seqRows[0].seq).padStart(5, '0')}`;

      await client.query(
        'UPDATE applications SET application_no = $1 WHERE id = $2::uuid',
        [appNumber, id]
      );

      await transitionApplicationStatusInTx(client, {
        applicationId: id,
        toStatus: 'submitted',
        actorId: req.user.id,
        actorRole: req.user.role,
        ipAddress: req.ip,
        reason: 'Application submitted after passing automated eligibility checks'
      });

      await assignBalancedVerifierInTx(client, id);
    });

    const application = await fetchHydratedApplicationById(id);
    return res.json({ application });
  })
);

// ============================================================================
// FR-APP-06: Downloadable Acknowledgement Slip PDF
// ============================================================================
router.get(
  '/:id/slip.pdf',
  requireAuth,
  asyncHandler(async (req, res) => {
    const application = await fetchHydratedApplicationById(req.params.id);
    if (!application) {
      return res.status(404).json({ error: 'Application not found.' });
    }
    const isOwner = application.studentUserId === req.user.id;
    const isAdmin = ADMIN_ROLES.includes(req.user.role);
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ error: 'Access denied to acknowledgement slip.' });
    }

    const pdfBuffer = await generateAcknowledgementSlipPdf(application);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="DIU-Nest-Slip-${application.appNumber}.pdf"`
    );
    return res.send(pdfBuffer);
  })
);

// ============================================================================
// FR-APP-07: Edit or Withdraw Before Deadline / Verification Start
// ============================================================================
router.put(
  '/:id/edit',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const {
      hallPreferences = [],
      roomType = 'quad',
      specialCategory = 'none',
      specialCategoryNotes = '',
      coCurricularLevel = 'none',
      coCurricularDetails = ''
    } = req.body || {};

    const { rows: appRows } = await query(
      `SELECT app.*, ac.close_at
       FROM applications app
       INNER JOIN application_cycles ac ON ac.id = app.cycle_id
       WHERE app.id = $1::uuid AND app.student_id = $2::uuid
       LIMIT 1`,
      [id, req.user.id]
    );
    if (appRows.length === 0) return res.status(404).json({ error: 'Application not found.' });
    const app = appRows[0];

    if (app.status !== 'submitted') {
      return res.status(409).json({
        error: `Application cannot be edited once verification has started (status: ${app.status}).`
      });
    }
    if (app.close_at && new Date(app.close_at).getTime() < Date.now()) {
      return res.status(410).json({ error: 'Cycle submission deadline has passed.' });
    }

    const validCoCurricular = ['none', 'club_member', 'club_executive', 'university_team', 'national_award'];
    const safeCoCurricularLevel = validCoCurricular.includes(String(coCurricularLevel))
      ? String(coCurricularLevel)
      : 'none';

    const primaryHallId = hallPreferences?.[0]?.hallId || app.preferred_hall_id;
    await withTransaction(async (client) => {
      await client.query(
        `UPDATE applications
         SET preferred_hall_id = $1::uuid,
             hall_preferences = $2::jsonb,
             room_type = $3::room_type_enum,
             special_category = $4,
             special_category_notes = $5,
             co_curricular_level = $6,
             co_curricular_details = $7,
             updated_at = NOW()
         WHERE id = $8::uuid`,
        [
          primaryHallId,
          JSON.stringify(hallPreferences),
          roomType,
          specialCategory,
          specialCategoryNotes || null,
          safeCoCurricularLevel,
          coCurricularDetails?.trim() || null,
          id
        ]
      );

      await client.query(
        `INSERT INTO application_status_history (
           application_id, from_status, to_status, changed_by, actor_role, remarks
         ) VALUES ($1::uuid, 'submitted', 'submitted', $2::uuid, $3, 'Application edited by student before verification')`,
        [id, req.user.id, req.user.role]
      );
    });

    const application = await fetchHydratedApplicationById(id);
    return res.json({ application });
  })
);

router.post(
  '/:id/withdraw',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { rows: appRows } = await query(
      `SELECT app.*, ac.close_at
       FROM applications app
       INNER JOIN application_cycles ac ON ac.id = app.cycle_id
       WHERE app.id = $1::uuid AND app.student_id = $2::uuid
       LIMIT 1`,
      [id, req.user.id]
    );
    if (appRows.length === 0) return res.status(404).json({ error: 'Application not found.' });
    const app = appRows[0];

    if (app.status !== 'submitted' && app.status !== 'draft') {
      return res.status(409).json({
        error: `Application cannot be withdrawn once verification has started (status: ${app.status}).`
      });
    }
    if (app.close_at && new Date(app.close_at).getTime() < Date.now()) {
      return res.status(410).json({ error: 'Cycle submission deadline has passed.' });
    }

    await withTransaction(async (client) => {
      await client.query('UPDATE applications SET withdrawn_at = NOW() WHERE id = $1::uuid', [id]);
      await transitionApplicationStatusInTx(client, {
        applicationId: id,
        toStatus: 'offer_expired_declined',
        actorId: req.user.id,
        actorRole: req.user.role,
        ipAddress: req.ip,
        reason: req.body?.reason || 'Withdrawn by student before verification'
      });
    });

    const application = await fetchHydratedApplicationById(id);
    return res.json({ application });
  })
);

router.patch(
  '/:id/rank',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { totalScore, rank } = req.body || {};
    await transitionApplicationStatus({
      applicationId: req.params.id,
      toStatus: 'scored_ranked',
      actorId: req.user?.id || null,
      actorRole: req.user?.role || null,
      ipAddress: req.ip,
      reason: 'Score and rank updated',
      totalScore,
      rank
    });
    let autoBooking = null;
    if (toStatus === 'verified') {
      const shouldAutoBook = autoBook === true || (autoBook !== false && (await isAutoBookOnApprovalEnabled()));
      if (shouldAutoBook) {
        autoBooking = await tryAutoBookSeatForApplication({
          applicationId: req.params.id,
          actorId: req.user?.id || null,
          ipAddress: req.ip
        });
      }
    }

    const application = await fetchHydratedApplicationById(req.params.id);
    return res.json({ application, autoBooking });
  })
);

router.post(
  '/auto-book-approved',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const summary = await autoBookApprovedApplications({
      actorId: req.user?.id || null,
      ipAddress: req.ip
    });
    return res.json(summary);
  })
);

router.post(
  '/:id/resubmit',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { rows: appRows } = await query(
      'SELECT * FROM applications WHERE id = $1::uuid AND student_id = $2::uuid LIMIT 1',
      [id, req.user.id]
    );
    if (appRows.length === 0) return res.status(404).json({ error: 'Application not found.' });
    const app = appRows[0];

    if (app.status !== 'correction_required') {
      return res.status(400).json({ error: 'Only applications marked correction_required can be resubmitted.' });
    }
    if (app.resubmission_deadline && new Date(app.resubmission_deadline).getTime() < Date.now()) {
      return res.status(410).json({ error: 'Resubmission deadline has expired.' });
    }

    await withTransaction(async (client) => {
      await client.query(
        `UPDATE application_documents
         SET verification_status = 'pending'
         WHERE application_id = $1::uuid AND verification_status = 'needs_correction'`,
        [id]
      );
      await client.query(
        'UPDATE applications SET resubmitted_at = NOW(), updated_at = NOW() WHERE id = $1::uuid',
        [id]
      );
      await transitionApplicationStatusInTx(client, {
        applicationId: id,
        toStatus: 'under_verification',
        actorId: req.user.id,
        actorRole: req.user.role,
        ipAddress: req.ip,
        reason: 'Student completed requested corrections and resubmitted'
      });
    });

    const application = await fetchHydratedApplicationById(id);
    return res.json({ application });
  })
);

router.post(
  '/:id/offer-seat',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { hallId, roomType, offerValidityHours } = req.body || {};
    const result = await allocateSeatTransactional({
      applicationId: req.params.id,
      hallId,
      roomType,
      offerValidityHours,
      actorId: req.user?.id || null,
      ipAddress: req.ip
    });
    return res.status(201).json(result);
  })
);

router.post(
  '/:id/accept',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { rows: offerRows } = await query(
      `SELECT id, offer_expires_at FROM allocations
       WHERE application_id = $1::uuid AND status = 'offered' LIMIT 1`,
      [id]
    );
    if (offerRows.length === 0) {
      return res.status(404).json({ error: 'No pending seat offer found for this application.' });
    }
    if (isOfferExpired(offerRows[0].offer_expires_at)) {
      return res.status(410).json({ error: 'Seat offer has expired and can no longer be accepted.' });
    }

    await withTransaction(async (client) => {
      await client.query(
        `UPDATE allocations
         SET status = 'accepted', accepted_at = COALESCE(accepted_at, NOW()), updated_at = NOW()
         WHERE id = $1::uuid AND status = 'offered'`,
        [offerRows[0].id]
      );
    });
    await transitionApplicationStatus({
      applicationId: id,
      toStatus: 'seat_accepted_payment',
      actorId: req.user?.id || null,
      actorRole: req.user?.role || null,
      ipAddress: req.ip,
      reason: 'Student accepted seat offer'
    });
    const application = await fetchHydratedApplicationById(id);
    return res.json({ application });
  })
);

router.post(
  '/:id/decline',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    let releasedHallId = null;
    await withTransaction(async (client) => {
      const { rows: allocs } = await client.query(
        `UPDATE allocations
         SET status = 'declined', updated_at = NOW()
         WHERE application_id = $1::uuid AND status IN ('offered', 'accepted')
         RETURNING seat_id`,
        [id]
      );
      if (allocs.length > 0) {
        const { rows: seatRows } = await client.query(
          `UPDATE seats SET status = 'available', updated_at = NOW()
           WHERE id = $1::uuid
           RETURNING room_id`,
          [allocs[0].seat_id]
        );
        if (seatRows.length > 0) {
          const { rows: rmRows } = await client.query(
            'SELECT hall_id FROM rooms WHERE id = $1::uuid',
            [seatRows[0].room_id]
          );
          releasedHallId = rmRows[0]?.hall_id || null;
        }
      }
    });
    await transitionApplicationStatus({
      applicationId: id,
      toStatus: 'offer_expired_declined',
      actorId: req.user?.id || null,
      actorRole: req.user?.role || null,
      ipAddress: req.ip,
      reason: req.body?.reason || 'Seat offer declined'
    });
    if (releasedHallId) {
      await promoteWaitlistForHall(releasedHallId);
    }
    const application = await fetchHydratedApplicationById(id);
    return res.json({ application });
  })
);

router.patch(
  '/:id/verify',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { decision, approved, remarks, autoBook } = req.body || {};
    let toStatus = 'verified';
    if (decision === 'reject') {
      toStatus = 'rejected_ineligible';
    } else if (decision === 'correction' || approved === false) {
      toStatus = 'correction_required';
    } else if (decision === 'verify' || approved === true) {
      toStatus = 'verified';
    }

    await withTransaction(async (client) => {
      const { rows: appRows } = await client.query(
        'SELECT * FROM applications WHERE id = $1::uuid FOR UPDATE',
        [req.params.id]
      );
      if (appRows.length === 0) {
        const err = new Error('Application not found.');
        err.statusCode = 404;
        throw err;
      }
      const app = appRows[0];

      if (
        (app.status === 'submitted' && (toStatus === 'verified' || toStatus === 'correction_required')) ||
        (app.status === 'correction_required' && toStatus === 'verified')
      ) {
        await transitionApplicationStatusInTx(client, {
          applicationId: req.params.id,
          toStatus: 'under_verification',
          actorId: req.user?.id || null,
          actorRole: req.user?.role || null,
          ipAddress: req.ip,
          reason: 'Verification review started'
        });
      }

      if (app.status !== toStatus) {
        await transitionApplicationStatusInTx(client, {
          applicationId: req.params.id,
          toStatus,
          actorId: req.user?.id || null,
          actorRole: req.user?.role || null,
          ipAddress: req.ip,
          reason:
            remarks ||
            (toStatus === 'verified'
              ? 'Documents verified'
              : toStatus === 'rejected_ineligible'
                ? 'Application rejected during verification'
                : 'Correction required')
        });
      }

      if (toStatus === 'verified') {
        const scoreSummary = await computeAndPersistMeritScoreInTx(client, req.params.id);
        await client.query(
          `INSERT INTO notifications (user_id, channel, title, body, sent_at)
           VALUES ($1::uuid, 'in_app', $2, $3, NOW())`,
          [
            app.student_id,
            `Application Verified (${app.application_no})`,
            `Your application ${app.application_no} has been verified. Computed merit score: ${scoreSummary?.totalScore ?? '-'} / 100.`
          ]
        );
      } else if (toStatus === 'correction_required') {
        const { rows: settingRows } = await client.query(
          "SELECT value FROM settings WHERE key = 'correctionWindowHours' LIMIT 1"
        );
        const hours = Number(parseJson(settingRows[0]?.value)) || 72;
        const { rows: dlRows } = await client.query(
          `UPDATE applications
           SET resubmission_deadline = NOW() + ($1 || ' hours')::interval,
               updated_at = NOW()
           WHERE id = $2::uuid
           RETURNING resubmission_deadline`,
          [String(hours), req.params.id]
        );
        const deadline = dlRows[0]?.resubmission_deadline;

        await assignBalancedVerifierInTx(client, req.params.id, {
          excludeVerifierId: app.assigned_verifier_id || req.user?.id || null
        });

        await client.query(
          `UPDATE application_documents
           SET verification_status = 'needs_correction',
               remarks = COALESCE($1, remarks),
               verified_by = $2::uuid,
               verified_at = NOW()
           WHERE application_id = $3::uuid AND verification_status = 'pending'`,
          [remarks || 'Correction requested by verification officer', req.user?.id || null, req.params.id]
        );

        await client.query(
          `INSERT INTO notifications (user_id, channel, title, body, sent_at)
           VALUES ($1::uuid, 'in_app', $2, $3, NOW())`,
          [
            app.student_id,
            `Action Required: Application Correction (${app.application_no})`,
            `${remarks || 'Please review and resubmit your flagged documents.'}${deadline ? ` Deadline: ${new Date(deadline).toISOString()}` : ''}`
          ]
        );
      }
    });

    let autoBooking = null;
    if (toStatus === 'verified') {
      const shouldAutoBook = autoBook === true || (autoBook !== false && (await isAutoBookOnApprovalEnabled()));
      if (shouldAutoBook) {
        autoBooking = await tryAutoBookSeatForApplication({
          applicationId: req.params.id,
          actorId: req.user?.id || null,
          ipAddress: req.ip
        });
      }
    }

    const application = await fetchHydratedApplicationById(req.params.id);
    return res.json({ application, autoBooking });
  })
);

router.post(
  '/auto-book-approved',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const summary = await autoBookApprovedApplications({
      actorId: req.user?.id || null,
      ipAddress: req.ip
    });
    return res.json(summary);
  })
);

router.post(
  '/:id/resubmit',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { rows: appRows } = await query(
      'SELECT * FROM applications WHERE id = $1::uuid AND student_id = $2::uuid LIMIT 1',
      [id, req.user.id]
    );
    if (appRows.length === 0) return res.status(404).json({ error: 'Application not found.' });
    const app = appRows[0];

    if (app.status !== 'correction_required') {
      return res.status(400).json({ error: 'Only applications marked correction_required can be resubmitted.' });
    }
    if (app.resubmission_deadline && new Date(app.resubmission_deadline).getTime() < Date.now()) {
      return res.status(410).json({ error: 'Resubmission deadline has expired.' });
    }

    await withTransaction(async (client) => {
      await client.query(
        `UPDATE application_documents
         SET verification_status = 'pending'
         WHERE application_id = $1::uuid AND verification_status = 'needs_correction'`,
        [id]
      );
      await client.query(
        'UPDATE applications SET resubmitted_at = NOW(), updated_at = NOW() WHERE id = $1::uuid',
        [id]
      );
      await transitionApplicationStatusInTx(client, {
        applicationId: id,
        toStatus: 'under_verification',
        actorId: req.user.id,
        actorRole: req.user.role,
        ipAddress: req.ip,
        reason: 'Student completed requested corrections and resubmitted'
      });
    });

    const application = await fetchHydratedApplicationById(id);
    return res.json({ application });
  })
);

router.post(
  '/check-in',
  optionalAuth,
  asyncHandler(async (req, res) => {
    let { applicationId, studentId } = req.body || {};
    if (!applicationId && studentId) {
      const { rows: appRows } = await query(
        `SELECT app.id FROM applications app
         INNER JOIN users u ON u.id = app.student_id
         WHERE u.university_id = $1 AND app.status = 'seat_accepted_payment'
         ORDER BY app.updated_at DESC LIMIT 1`,
        [studentId]
      );
      applicationId = appRows[0]?.id;
    }
    if (!applicationId) return res.status(400).json({ error: 'applicationId or studentId is required.' });

    const { rows: allocLookup } = await query(
      `SELECT id FROM allocations
       WHERE application_id = $1::uuid AND status IN ('offered', 'accepted', 'allocated')
       ORDER BY created_at DESC LIMIT 1`,
      [applicationId]
    );
    if (allocLookup.length === 0) {
      return res.status(400).json({ error: 'No eligible seat allocation found for check-in.' });
    }
    await assertPaidTrimesterForAllocation(allocLookup[0].id);

    await withTransaction(async (client) => {
      const { rows: allocs } = await client.query(
        `UPDATE allocations
         SET status = 'checked_in', check_in_date = COALESCE(check_in_date, CURRENT_DATE), updated_at = NOW()
         WHERE application_id = $1::uuid AND status IN ('accepted', 'allocated')
         RETURNING seat_id`,
        [applicationId]
      );
      if (allocs.length > 0) {
        await client.query(
          "UPDATE seats SET status = 'occupied', updated_at = NOW() WHERE id = $1::uuid",
          [allocs[0].seat_id]
        );
      }
    });
    await transitionApplicationStatus({
      applicationId,
      toStatus: 'allocated_checked_in',
      actorId: req.user?.id || null,
      actorRole: req.user?.role || null,
      ipAddress: req.ip,
      reason: 'Resident checked in'
    });
    const application = await fetchHydratedApplicationById(applicationId);
    return res.json({ application });
  })
);

router.post(
  '/check-out',
  optionalAuth,
  asyncHandler(async (req, res) => {
    let { applicationId, studentId } = req.body || {};
    if (!applicationId && studentId) {
      const { rows: appRows } = await query(
        `SELECT app.id FROM applications app
         INNER JOIN users u ON u.id = app.student_id
         WHERE u.university_id = $1 AND app.status = 'allocated_checked_in'
         ORDER BY app.updated_at DESC LIMIT 1`,
        [studentId]
      );
      applicationId = appRows[0]?.id;
    }
    if (!applicationId) return res.status(400).json({ error: 'applicationId or studentId is required.' });

    const { rows: allocLookup } = await query(
      `SELECT id FROM allocations
       WHERE application_id = $1::uuid AND status IN ('offered', 'accepted', 'allocated')
       ORDER BY created_at DESC LIMIT 1`,
      [applicationId]
    );
    if (allocLookup.length === 0) {
      return res.status(400).json({ error: 'No eligible seat allocation found for check-in.' });
    }
    await assertPaidTrimesterForAllocation(allocLookup[0].id);
    await withTransaction(async (client) => {
      const { rows: allocs } = await client.query(
        `UPDATE allocations
         SET status = 'vacated', check_out_date = CURRENT_DATE, updated_at = NOW()
         WHERE application_id = $1::uuid AND status IN ('allocated', 'checked_in')
         RETURNING seat_id`,
        [applicationId]
      );
      if (allocs.length > 0) {
        await client.query(
          "UPDATE seats SET status = 'available', updated_at = NOW() WHERE id = $1::uuid",
          [allocs[0].seat_id]
        );
      }
    });
    const application = await fetchHydratedApplicationById(applicationId);
    return res.json({ application });
  })
);

export default router;
