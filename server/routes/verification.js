import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query, parseJson, withTransaction } from '../db.js';
import {
  asyncHandler,
  requireAuth,
  requireRole,
  recordAuditLog
} from '../middleware/auth.js';
import { transitionApplicationStatusInTx } from '../repositories/index.js';
import { findUserById, mapUserRowToFrontend } from '../repositories/userRepo.js';
import {
  computeSha256,
  detectAndFlagSuspiciousApplication
} from '../services/fraudDetectionService.js';
import { computeAndPersistMeritScoreInTx } from '../services/meritScoringService.js';
import { validateDocumentUpload } from '../../shared/profileValidation.js';
import {
  isAutoBookOnApprovalEnabled,
  tryAutoBookSeatForApplication
} from '../services/autoSeatBookingService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOAD_ROOT = path.resolve(__dirname, '../uploads/student-docs');

const VERIFIER_ROLES = ['verification_officer', 'hall_admin', 'warden', 'provost', 'super_admin'];
const router = Router();

function mapQueueStatusToDbFilter(uiStatus) {
  switch (String(uiStatus || '').toLowerCase()) {
    case 'pending':
      return ['submitted'];
    case 'in_review':
      return ['under_verification'];
    case 'needs_correction':
      return ['correction_required'];
    case 'resubmitted':
      return ['submitted', 'under_verification'];
    case 'approved':
      return ['verified', 'scored_ranked', 'shortlisted', 'seat_offered', 'seat_accepted_payment', 'allocated_checked_in'];
    case 'rejected':
      return ['rejected_ineligible'];
    default:
      return null;
  }
}

export function validateDocumentReviewInput({ status, remarks }) {
  const validStatuses = ['approved', 'rejected', 'needs_correction'];
  if (!validStatuses.includes(status)) {
    return { valid: false, error: `Invalid document status '${status}'.` };
  }
  if ((status === 'rejected' || status === 'needs_correction') && (!remarks || !String(remarks).trim())) {
    return {
      valid: false,
      error: `Remarks are mandatory when marking a document as '${status}'.`
    };
  }
  return { valid: true };
}

async function getCorrectionWindowHours(clientOrDb = { query }) {
  const { rows } = await clientOrDb.query(
    "SELECT value FROM settings WHERE key = 'correctionWindowHours' LIMIT 1"
  );
  if (rows.length === 0) return 72;
  const parsed = Number(parseJson(rows[0].value));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 72;
}

async function syncStudentDocsToApplication(applicationId, studentUserId) {
  const [{ rows: appDocs }, { rows: stuDocs }] = await Promise.all([
    query('SELECT * FROM application_documents WHERE application_id = $1::uuid', [applicationId]),
    query('SELECT * FROM student_documents WHERE user_id = $1::uuid', [studentUserId])
  ]);

  if (appDocs.length > 0 || stuDocs.length === 0) {
    return;
  }

  const mapDocType = {
    profile_photo: 'photograph',
    student_id_card: 'id_card',
    nid_or_birth_cert: 'other'
  };

  for (const sd of stuDocs) {
    const mappedType = mapDocType[sd.doc_type] || 'other';
    await query(
      `INSERT INTO application_documents (
         application_id, doc_type, file_key, mime_type, size_bytes, sha256_hash, version, verification_status
       ) VALUES ($1::uuid, $2::document_type, $3, $4, $5, $6, $7, 'pending')`,
      [applicationId, mappedType, sd.file_key, sd.mime_type, sd.size_bytes, sd.sha256_hash, sd.version || 1]
    );
  }
}

// ============================================================================
// FR-VER-01: Verification Queue & Workload Assignment
// ============================================================================
router.get(
  '/queue',
  requireAuth,
  requireRole(...VERIFIER_ROLES),
  asyncHandler(async (req, res) => {
    const {
      hallId = '',
      status = '',
      fromDate = '',
      toDate = '',
      view = 'all',
      flaggedOnly = 'false',
      sort = 'oldest',
      page = '1',
      limit = '10'
    } = req.query;

    const conditions = [];
    const params = [];

    if (hallId) {
      params.push(hallId);
      conditions.push(`app.preferred_hall_id = $${params.length}::uuid`);
    }

    if (status === 'flagged') {
      conditions.push(
        `EXISTS (SELECT 1 FROM verification_flags vf WHERE vf.application_id = app.id AND vf.status = 'open')`
      );
    } else if (status === 'resubmitted') {
      conditions.push('app.resubmitted_at IS NOT NULL');
    } else if (status) {
      const dbStatuses = mapQueueStatusToDbFilter(status);
      if (dbStatuses) {
        params.push(dbStatuses);
        conditions.push(`app.status::text = ANY($${params.length})`);
      }
    } else {
      conditions.push(
        `app.status IN ('submitted', 'under_verification', 'correction_required', 'verified', 'rejected_ineligible')`
      );
    }

    if (fromDate) {
      params.push(fromDate);
      conditions.push(`COALESCE(app.submitted_at, app.created_at) >= $${params.length}::timestamptz`);
    }
    if (toDate) {
      params.push(`${toDate}T23:59:59Z`);
      conditions.push(`COALESCE(app.submitted_at, app.created_at) <= $${params.length}::timestamptz`);
    }

    if (view === 'mine') {
      params.push(req.user.id);
      conditions.push(`app.assigned_verifier_id = $${params.length}::uuid`);
    } else if (view === 'unassigned') {
      conditions.push('app.assigned_verifier_id IS NULL');
    }

    if (flaggedOnly === 'true') {
      conditions.push(
        `EXISTS (SELECT 1 FROM verification_flags vf WHERE vf.application_id = app.id AND vf.status = 'open')`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    let orderClause = 'ORDER BY app.resubmitted_at DESC NULLS LAST, COALESCE(app.submitted_at, app.created_at) ASC';
    if (sort === 'newest') {
      orderClause = 'ORDER BY COALESCE(app.resubmitted_at, app.submitted_at, app.created_at) DESC';
    } else if (sort === 'flagged_first') {
      orderClause =
        'ORDER BY open_flag_count DESC, app.resubmitted_at DESC NULLS LAST, COALESCE(app.submitted_at, app.created_at) ASC';
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));
    const offset = (pageNum - 1) * limitNum;

    const baseQuery = `
      SELECT
        app.id,
        app.application_no,
        app.status,
        app.submitted_at,
        app.updated_at,
        app.resubmitted_at,
        app.resubmission_deadline,
        app.assigned_verifier_id,
        app.assigned_at,
        u.id AS student_user_id,
        u.university_id AS student_id,
        u.full_name AS student_name,
        sp.department,
        sp.cgpa,
        h.id AS hall_id,
        h.name AS hall_name,
        v.full_name AS assigned_verifier_name,
        (SELECT COUNT(*)::int FROM verification_flags vf WHERE vf.application_id = app.id AND vf.status = 'open') AS open_flag_count,
        (SELECT COUNT(*)::int FROM application_documents ad WHERE ad.application_id = app.id) AS total_docs,
        (SELECT COUNT(*)::int FROM application_documents ad WHERE ad.application_id = app.id AND ad.verification_status = 'approved') AS approved_docs
      FROM applications app
      INNER JOIN users u ON u.id = app.student_id
      LEFT JOIN student_profiles sp ON sp.user_id = u.id
      LEFT JOIN halls h ON h.id = app.preferred_hall_id
      LEFT JOIN users v ON v.id = app.assigned_verifier_id
      ${whereClause}
    `;

    const [{ rows: countRows }, { rows: itemRows }, { rows: officerRows }] = await Promise.all([
      query(`SELECT COUNT(*)::int AS total FROM (${baseQuery}) sub`, params),
      query(`${baseQuery} ${orderClause} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [
        ...params,
        limitNum,
        offset
      ]),
      query(`
        SELECT
          u.id,
          u.full_name AS name,
          u.email,
          r.name::text AS role,
          COUNT(app.id) FILTER (WHERE app.status IN ('submitted', 'under_verification', 'correction_required'))::int AS active_workload
        FROM users u
        INNER JOIN user_roles ur ON ur.user_id = u.id
        INNER JOIN roles r ON r.id = ur.role_id
        LEFT JOIN applications app ON app.assigned_verifier_id = u.id
        WHERE r.name IN ('verification_officer', 'hall_admin', 'provost', 'super_admin')
          AND u.status = 'active'
        GROUP BY u.id, u.full_name, u.email, r.name
        ORDER BY active_workload ASC, u.full_name ASC
      `)
    ]);

    const total = countRows[0]?.total || 0;

    return res.json({
      items: itemRows.map((r) => ({
        id: r.id,
        appNumber: r.application_no,
        status: r.status,
        submittedAt: r.submitted_at,
        updatedAt: r.updated_at,
        resubmittedAt: r.resubmitted_at,
        resubmissionDeadline: r.resubmission_deadline,
        assignedVerifierId: r.assigned_verifier_id,
        assignedVerifierName: r.assigned_verifier_name,
        assignedAt: r.assigned_at,
        studentUserId: r.student_user_id,
        studentId: r.student_id,
        studentName: r.student_name,
        department: r.department,
        cgpa: r.cgpa != null ? Number(r.cgpa) : null,
        hallId: r.hall_id,
        hallName: r.hall_name,
        openFlagCount: r.open_flag_count,
        totalDocs: r.total_docs,
        approvedDocs: r.approved_docs
      })),
      total,
      page: pageNum,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
      officers: officerRows
    });
  })
);

router.post(
  '/:applicationId/assign',
  requireAuth,
  requireRole(...VERIFIER_ROLES),
  asyncHandler(async (req, res) => {
    const { applicationId } = req.params;
    const verifierId = req.body?.verifierId || req.user.id;

    const { rows } = await query(
      `UPDATE applications
       SET assigned_verifier_id = $1::uuid,
           assigned_at = NOW(),
           status = CASE WHEN status = 'submitted' THEN 'under_verification'::application_status ELSE status END,
           updated_at = NOW()
       WHERE id = $2::uuid
       RETURNING id, application_no, assigned_verifier_id, status`,
      [verifierId, applicationId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Application not found.' });
    }

    await recordAuditLog({
      action: 'VERIFIER_ASSIGNED',
      target: rows[0].application_no,
      user: req.user.name,
      role: req.user.role,
      actorId: req.user.id,
      entity: 'applications',
      entityId: applicationId,
      afterData: { assignedVerifierId: verifierId },
      ipAddress: req.ip,
      justification: `Assigned application to verifier ${verifierId}`
    });

    return res.json({ application: rows[0] });
  })
);

router.post(
  '/auto-assign',
  requireAuth,
  requireRole(...VERIFIER_ROLES),
  asyncHandler(async (req, res) => {
    const { rows: officers } = await query(`
      SELECT u.id, u.full_name,
             COUNT(app.id) FILTER (WHERE app.status IN ('submitted', 'under_verification', 'correction_required'))::int AS load
      FROM users u
      INNER JOIN user_roles ur ON ur.user_id = u.id
      INNER JOIN roles r ON r.id = ur.role_id
      LEFT JOIN applications app ON app.assigned_verifier_id = u.id
      WHERE r.name IN ('verification_officer', 'hall_admin')
        AND u.status = 'active'
      GROUP BY u.id, u.full_name
      ORDER BY load ASC, u.full_name ASC
    `);

    if (officers.length === 0) {
      return res.status(400).json({ error: 'No active verification officers available.' });
    }

    const { rows: unassigned } = await query(
      `SELECT id, application_no
       FROM applications
       WHERE assigned_verifier_id IS NULL
         AND status IN ('submitted', 'under_verification')
       ORDER BY COALESCE(submitted_at, created_at) ASC`
    );

    let assignedCount = 0;
    for (const app of unassigned) {
      officers.sort((a, b) => a.load - b.load);
      const chosen = officers[0];
      await query(
        `UPDATE applications
         SET assigned_verifier_id = $1::uuid,
             assigned_at = NOW(),
             status = CASE WHEN status = 'submitted' THEN 'under_verification'::application_status ELSE status END,
             updated_at = NOW()
         WHERE id = $2::uuid`,
        [chosen.id, app.id]
      );
      chosen.load += 1;
      assignedCount += 1;
    }

    return res.json({ assignedCount });
  })
);

// ============================================================================
// FR-VER-03 (Student-side): View own flagged docs & resubmit before deadline
// ============================================================================
router.get(
  '/my-corrections',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rows: appRows } = await query(
      `SELECT id, application_no, status, resubmission_deadline, resubmitted_at
       FROM applications
       WHERE student_id = $1::uuid
         AND status = 'correction_required'
       ORDER BY updated_at DESC
       LIMIT 1`,
      [req.user.id]
    );

    if (appRows.length === 0) {
      return res.json({ application: null, documents: [] });
    }

    const app = appRows[0];
    const { rows: docRows } = await query(
      `SELECT id, doc_type, mime_type, size_bytes, verification_status, remarks, version, uploaded_at
       FROM application_documents
       WHERE application_id = $1::uuid
       ORDER BY uploaded_at ASC`,
      [app.id]
    );

    return res.json({
      application: {
        id: app.id,
        appNumber: app.application_no,
        status: app.status,
        resubmissionDeadline: app.resubmission_deadline,
        isExpired: app.resubmission_deadline
          ? new Date(app.resubmission_deadline).getTime() < Date.now()
          : false
      },
      documents: docRows.map((d) => ({
        id: d.id,
        docType: d.doc_type,
        mimeType: d.mime_type,
        sizeBytes: d.size_bytes,
        verificationStatus: d.verification_status,
        remarks: d.remarks,
        version: d.version,
        uploadedAt: d.uploaded_at
      }))
    });
  })
);

router.post(
  '/resubmit/:applicationId/documents/:docId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { applicationId, docId } = req.params;
    const { fileName, mimeType, dataBase64 } = req.body || {};

    if (!dataBase64 || typeof dataBase64 !== 'string') {
      return res.status(400).json({ error: 'File content (dataBase64) is required.' });
    }

    const { rows: appRows } = await query(
      'SELECT * FROM applications WHERE id = $1::uuid AND student_id = $2::uuid LIMIT 1',
      [applicationId, req.user.id]
    );
    if (appRows.length === 0) {
      return res.status(404).json({ error: 'Application not found for this student.' });
    }

    const app = appRows[0];
    if (app.resubmission_deadline && new Date(app.resubmission_deadline).getTime() < Date.now()) {
      return res.status(410).json({
        error: 'Resubmission deadline has expired. Contact the Hall Verification Office.'
      });
    }

    const { rows: docRows } = await query(
      'SELECT * FROM application_documents WHERE id = $1::uuid AND application_id = $2::uuid LIMIT 1',
      [docId, applicationId]
    );
    if (docRows.length === 0) {
      return res.status(404).json({ error: 'Document not found.' });
    }
    const existingDoc = docRows[0];
    if (existingDoc.verification_status !== 'needs_correction') {
      return res.status(400).json({ error: 'Only documents marked needs_correction can be resubmitted.' });
    }

    const base64Payload = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
    const buffer = Buffer.from(base64Payload, 'base64');
    const ruleType = existingDoc.doc_type === 'photograph' ? 'profile_photo' : 'student_id_card';
    const validation = validateDocumentUpload({ docType: ruleType, mimeType, sizeBytes: buffer.length });
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }

    const ext =
      mimeType === 'application/pdf'
        ? 'pdf'
        : mimeType === 'image/png'
          ? 'png'
          : mimeType === 'image/webp'
            ? 'webp'
            : 'jpg';
    const nextVersion = (existingDoc.version || 1) + 1;
    const userDir = path.join(UPLOAD_ROOT, req.user.id);
    fs.mkdirSync(userDir, { recursive: true });
    const fileKey = path.join(req.user.id, `${existingDoc.doc_type}_v${nextVersion}.${ext}`);
    fs.writeFileSync(path.join(UPLOAD_ROOT, fileKey), buffer);
    const sha256Hash = computeSha256(buffer);

    await withTransaction(async (client) => {
      // Preserve previous review history & increment version
      await client.query(
        `INSERT INTO document_review_history (
           document_id, application_id, version, previous_status, new_status, remarks, reviewed_by
         ) VALUES ($1::uuid, $2::uuid, $3, $4, 'pending', $5, $6::uuid)`,
        [
          docId,
          applicationId,
          nextVersion,
          existingDoc.verification_status,
          `Student resubmitted ${fileName || existingDoc.doc_type} (v${nextVersion})`,
          req.user.id
        ]
      );

      await client.query(
        `UPDATE application_documents
         SET file_key = $1,
             mime_type = $2,
             size_bytes = $3,
             sha256_hash = $4,
             version = $5,
             verification_status = 'pending',
             uploaded_at = NOW()
         WHERE id = $6::uuid`,
        [fileKey, mimeType, buffer.length, sha256Hash, nextVersion, docId]
      );

      await client.query(
        `UPDATE applications
         SET resubmitted_at = NOW(), updated_at = NOW()
         WHERE id = $1::uuid`,
        [applicationId]
      );

      if (app.status === 'correction_required') {
        await transitionApplicationStatusInTx(client, {
          applicationId,
          toStatus: 'under_verification',
          actorId: req.user.id,
          ipAddress: req.ip,
          reason: `Student resubmitted flagged document (${existingDoc.doc_type} v${nextVersion})`
        });
      }

      if (app.assigned_verifier_id) {
        await client.query(
          `INSERT INTO notifications (user_id, channel, title, body, sent_at)
           VALUES ($1::uuid, 'in_app', $2, $3, NOW())`,
          [
            app.assigned_verifier_id,
            `Document Resubmitted (${app.application_no})`,
            `Student resubmitted ${existingDoc.doc_type} (v${nextVersion}) for ${app.application_no}.`
          ]
        );
      }
    });

    await detectAndFlagSuspiciousApplication({ applicationId, studentUserId: req.user.id });

    return res.json({ message: 'Document resubmitted successfully and routed back to verification.' });
  })
);

// ============================================================================
// FR-VER-02 & FR-VER-05: Application Detail, Per-Doc Review & Flag Resolution
// ============================================================================
router.get(
  '/documents/:docId/file',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `SELECT ad.*, app.student_id
       FROM application_documents ad
       INNER JOIN applications app ON app.id = ad.application_id
       WHERE ad.id = $1::uuid
       LIMIT 1`,
      [req.params.docId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    const doc = rows[0];
    const isOwner = doc.student_id === req.user.id;
    const isVerifier = VERIFIER_ROLES.includes(req.user.role);
    if (!isOwner && !isVerifier) {
      return res.status(403).json({ error: 'Access denied to document.' });
    }

    const fullPath = path.join(UPLOAD_ROOT, doc.file_key);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Stored file not found on disk.' });
    }

    res.setHeader('Content-Type', doc.mime_type);
    res.setHeader('Content-Disposition', `inline; filename="${path.basename(doc.file_key)}"`);
    return fs.createReadStream(fullPath).pipe(res);
  })
);

router.get(
  '/:applicationId',
  requireAuth,
  requireRole(...VERIFIER_ROLES),
  asyncHandler(async (req, res) => {
    const { applicationId } = req.params;
    const { rows: appRows } = await query(
      `SELECT app.*, h.name AS hall_name, v.full_name AS assigned_verifier_name
       FROM applications app
       LEFT JOIN halls h ON h.id = app.preferred_hall_id
       LEFT JOIN users v ON v.id = app.assigned_verifier_id
       WHERE app.id = $1::uuid
       LIMIT 1`,
      [applicationId]
    );
    if (appRows.length === 0) {
      return res.status(404).json({ error: 'Application not found.' });
    }
    const app = appRows[0];

    await syncStudentDocsToApplication(applicationId, app.student_id);
    await detectAndFlagSuspiciousApplication({ applicationId, studentUserId: app.student_id });

    const [studentRow, { rows: docRows }, { rows: historyRows }, { rows: flagRows }] =
      await Promise.all([
        findUserById(app.student_id),
        query(
          `SELECT ad.*, u.full_name AS verified_by_name
           FROM application_documents ad
           LEFT JOIN users u ON u.id = ad.verified_by
           WHERE ad.application_id = $1::uuid
           ORDER BY ad.doc_type ASC`,
          [applicationId]
        ),
        query(
          `SELECT drh.*, u.full_name AS reviewed_by_name
           FROM document_review_history drh
           LEFT JOIN users u ON u.id = drh.reviewed_by
           WHERE drh.application_id = $1::uuid
           ORDER BY drh.reviewed_at DESC`,
          [applicationId]
        ),
        query(
          `SELECT vf.*, u.full_name AS resolved_by_name
           FROM verification_flags vf
           LEFT JOIN users u ON u.id = vf.resolved_by
           WHERE vf.application_id = $1::uuid
           ORDER BY vf.created_at DESC`,
          [applicationId]
        )
      ]);

    return res.json({
      application: {
        id: app.id,
        appNumber: app.application_no,
        status: app.status,
        hallName: app.hall_name,
        roomType: app.room_type,
        submittedAt: app.submitted_at,
        resubmissionDeadline: app.resubmission_deadline,
        resubmittedAt: app.resubmitted_at,
        assignedVerifierId: app.assigned_verifier_id,
        assignedVerifierName: app.assigned_verifier_name
      },
      studentProfile: studentRow ? mapUserRowToFrontend(studentRow) : null,
      documents: docRows.map((d) => ({
        id: d.id,
        docType: d.doc_type,
        fileKey: d.file_key,
        mimeType: d.mime_type,
        sizeBytes: d.size_bytes,
        sha256Hash: d.sha256_hash,
        version: d.version,
        verificationStatus: d.verification_status,
        verifiedBy: d.verified_by_name,
        remarks: d.remarks,
        uploadedAt: d.uploaded_at,
        verifiedAt: d.verified_at,
        url: `/api/verification/documents/${d.id}/file`
      })),
      reviewHistory: historyRows.map((h) => ({
        id: h.id,
        documentId: h.document_id,
        version: h.version,
        previousStatus: h.previous_status,
        newStatus: h.new_status,
        remarks: h.remarks,
        reviewedBy: h.reviewed_by_name,
        reviewedAt: h.reviewed_at
      })),
      flags: flagRows.map((f) => ({
        id: f.id,
        documentId: f.document_id,
        flagType: f.flag_type,
        severity: f.severity,
        reason: f.reason,
        linkedRecordIds: parseJson(f.linked_record_ids) || [],
        status: f.status,
        resolvedBy: f.resolved_by_name,
        resolutionNotes: f.resolution_notes,
        createdAt: f.created_at,
        resolvedAt: f.resolved_at
      }))
    });
  })
);

router.patch(
  '/:applicationId/documents/:docId',
  requireAuth,
  requireRole(...VERIFIER_ROLES),
  asyncHandler(async (req, res) => {
    const { applicationId, docId } = req.params;
    const { status, remarks = '' } = req.body || {};

    const check = validateDocumentReviewInput({ status, remarks });
    if (!check.valid) {
      return res.status(400).json({ error: check.error });
    }

    const result = await withTransaction(async (client) => {
      const { rows: docRows } = await client.query(
        'SELECT * FROM application_documents WHERE id = $1::uuid AND application_id = $2::uuid FOR UPDATE',
        [docId, applicationId]
      );
      if (docRows.length === 0) {
        const err = new Error('Document not found.');
        err.statusCode = 404;
        throw err;
      }

      const prevDoc = docRows[0];

      await client.query(
        `UPDATE application_documents
         SET verification_status = $1::doc_verification_status,
             verified_by = $2::uuid,
             remarks = $3,
             verified_at = NOW()
         WHERE id = $4::uuid`,
        [status, req.user.id, remarks.trim() || null, docId]
      );

      await client.query(
        `INSERT INTO document_review_history (
           document_id, application_id, version, previous_status, new_status, remarks, reviewed_by
         ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7::uuid)`,
        [
          docId,
          applicationId,
          prevDoc.version || 1,
          prevDoc.verification_status,
          status,
          remarks.trim() || null,
          req.user.id
        ]
      );

      // Re-evaluate overall application status once all documents have been reviewed
      const { rows: allDocs } = await client.query(
        'SELECT id, doc_type, verification_status, remarks FROM application_documents WHERE application_id = $1::uuid',
        [applicationId]
      );
      const { rows: appRows } = await client.query(
        'SELECT * FROM applications WHERE id = $1::uuid FOR UPDATE',
        [applicationId]
      );
      const app = appRows[0];

      const hasPending = allDocs.some((d) => d.verification_status === 'pending');
      const hasRejected = allDocs.some((d) => d.verification_status === 'rejected');
      const correctionDocs = allDocs.filter((d) => d.verification_status === 'needs_correction');

      let derivedStatus = app.status;
      let resubmissionDeadline = app.resubmission_deadline;

      if (!hasPending) {
        if (hasRejected) {
          if (app.status !== 'rejected_ineligible') {
            await transitionApplicationStatusInTx(client, {
              applicationId,
              toStatus: 'rejected_ineligible',
              actorId: req.user.id,
              ipAddress: req.ip,
              reason: 'One or more required documents rejected during verification'
            });
            derivedStatus = 'rejected_ineligible';
          }
        } else if (correctionDocs.length > 0) {
          const windowHours = await getCorrectionWindowHours(client);
          const { rows: deadlineRows } = await client.query(
            `UPDATE applications
             SET resubmission_deadline = NOW() + ($1 || ' hours')::interval,
                 updated_at = NOW()
             WHERE id = $2::uuid
             RETURNING resubmission_deadline`,
            [String(windowHours), applicationId]
          );
          resubmissionDeadline = deadlineRows[0].resubmission_deadline;

          if (app.status !== 'correction_required') {
            if (app.status === 'submitted') {
              await transitionApplicationStatusInTx(client, {
                applicationId,
                toStatus: 'under_verification',
                actorId: req.user.id,
                ipAddress: req.ip,
                reason: 'Moved to verification review'
              });
            }
            await transitionApplicationStatusInTx(client, {
              applicationId,
              toStatus: 'correction_required',
              actorId: req.user.id,
              ipAddress: req.ip,
              reason: `Correction requested for: ${correctionDocs.map((d) => d.doc_type).join(', ')}`
            });
            derivedStatus = 'correction_required';
          }

          const docList = correctionDocs
            .map((d) => `${d.doc_type} (${d.remarks || 'Needs correction'})`)
            .join('; ');
          await client.query(
            `INSERT INTO notifications (user_id, channel, title, body, sent_at)
             VALUES ($1::uuid, 'in_app', $2, $3, NOW())`,
            [
              app.student_id,
              `Action Required: Document Correction (${app.application_no})`,
              `Please resubmit the following document(s) before ${new Date(resubmissionDeadline).toISOString()}: ${docList}`
            ]
          );
        } else {
          // All approved — FR-VER-05 requires open flags to be resolved before final approval
          const { rows: openFlags } = await client.query(
            "SELECT id FROM verification_flags WHERE application_id = $1::uuid AND status = 'open'",
            [applicationId]
          );
          if (openFlags.length > 0) {
            const err = new Error(
              `Cannot approve application while ${openFlags.length} suspicious-case flag(s) remain open.`
            );
            err.statusCode = 409;
            throw err;
          }

          if (app.status === 'submitted') {
            await transitionApplicationStatusInTx(client, {
              applicationId,
              toStatus: 'under_verification',
              actorId: req.user.id,
              ipAddress: req.ip,
              reason: 'Started verification review'
            });
          }
          if (app.status !== 'verified') {
            await transitionApplicationStatusInTx(client, {
              applicationId,
              toStatus: 'verified',
              actorId: req.user.id,
              ipAddress: req.ip,
              reason: 'All uploaded documents approved'
            });
            const scoreSummary = await computeAndPersistMeritScoreInTx(client, applicationId);
            await client.query(
              `INSERT INTO notifications (user_id, channel, title, body, sent_at)
               VALUES ($1::uuid, 'in_app', $2, $3, NOW())`,
              [
                app.student_id,
                `Application Verified (${app.application_no})`,
                `All documents for ${app.application_no} have been verified. Your computed merit score is ${scoreSummary?.totalScore ?? '-'} / 100.`
              ]
            );
            derivedStatus = 'verified';
          }
        }
      }

      return { derivedStatus, resubmissionDeadline };
    });

    let autoBooking = null;
    if (result.derivedStatus === 'verified' && (await isAutoBookOnApprovalEnabled())) {
      autoBooking = await tryAutoBookSeatForApplication({
        applicationId,
        actorId: req.user?.id || null,
        ipAddress: req.ip
      });
    }

    return res.json({ ...result, autoBooking });
  })
);

router.post(
  '/flags/:flagId/resolve',
  requireAuth,
  requireRole(...VERIFIER_ROLES),
  asyncHandler(async (req, res) => {
    const { flagId } = req.params;
    const { status = 'resolved', resolutionNotes = '' } = req.body || {};

    if (!['resolved', 'dismissed'].includes(status)) {
      return res.status(400).json({ error: "Flag status must be 'resolved' or 'dismissed'." });
    }
    if (!String(resolutionNotes).trim()) {
      return res.status(400).json({ error: 'Logged justification (resolutionNotes) is required.' });
    }

    const { rows } = await query(
      `UPDATE verification_flags
       SET status = $1,
           resolved_by = $2::uuid,
           resolution_notes = $3,
           resolved_at = NOW()
       WHERE id = $4::uuid
       RETURNING *`,
      [status, req.user.id, resolutionNotes.trim(), flagId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Verification flag not found.' });
    }

    await recordAuditLog({
      action: `VERIFICATION_FLAG_${status.toUpperCase()}`,
      target: rows[0].flag_type,
      user: req.user.name,
      role: req.user.role,
      actorId: req.user.id,
      entity: 'verification_flags',
      entityId: flagId,
      afterData: { status, resolutionNotes: resolutionNotes.trim() },
      ipAddress: req.ip,
      justification: resolutionNotes.trim()
    });

    return res.json({ flag: rows[0] });
  })
);

export default router;
