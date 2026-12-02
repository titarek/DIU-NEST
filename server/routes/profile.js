import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query } from '../db.js';
import { asyncHandler, requireAuth, recordAuditLog } from '../middleware/auth.js';
import { findUserById, mapUserRowToFrontend } from '../repositories/userRepo.js';
import { calculateCampusDistance } from '../services/distanceService.js';
import { computeSha256 } from '../services/fraudDetectionService.js';
import {
  ACADEMIC_FIELDS,
  validateProfileInput,
  validateDocumentUpload,
  computeProfileCompleteness
} from '../../shared/profileValidation.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOAD_ROOT = path.resolve(__dirname, '../uploads/student-docs');

const ADMIN_VIEW_ROLES = ['super_admin', 'provost', 'verification_officer', 'warden', 'hall_admin'];

const router = Router();

async function getUserDocuments(userId) {
  const { rows } = await query(
    `SELECT id, user_id, doc_type, file_key, original_name, mime_type, size_bytes, uploaded_at
     FROM student_documents
     WHERE user_id = $1::uuid
     ORDER BY uploaded_at DESC`,
    [userId]
  );
  return rows.map((d) => ({
    id: d.id,
    userId: d.user_id,
    docType: d.doc_type,
    fileKey: d.file_key,
    originalName: d.original_name,
    mimeType: d.mime_type,
    sizeBytes: d.size_bytes,
    uploadedAt: d.uploaded_at,
    url: `/api/profile/documents/${d.id}/file`
  }));
}

async function getHydratedProfile(userId) {
  const [userRow, documents] = await Promise.all([
    findUserById(userId),
    getUserDocuments(userId)
  ]);
  if (!userRow) return null;
  const profile = mapUserRowToFrontend(userRow);
  const completeness = computeProfileCompleteness(profile, documents);
  return { profile, documents, completeness };
}

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = await getHydratedProfile(req.user.id);
    if (!data) {
      return res.status(404).json({ error: 'Student profile not found.' });
    }
    return res.json(data);
  })
);

router.put(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const existingRow = await findUserById(req.user.id);
    if (!existingRow) {
      return res.status(404).json({ error: 'Student profile not found.' });
    }

    const body = req.body || {};

    // FR-PROF-02: Enforce academicDataLocked if university import has locked academic fields
    if (existingRow.academic_data_locked) {
      const attemptedAcademicChanges = ACADEMIC_FIELDS.filter((field) => {
        if (body[field] === undefined) return false;
        const currentVal = existingRow[field] == null ? '' : String(existingRow[field]);
        return String(body[field]) !== currentVal;
      });
      if (attemptedAcademicChanges.length > 0) {
        return res.status(403).json({
          error: `Academic data is locked (${existingRow.academic_data_source || 'university_import'}) and cannot be edited: ${attemptedAcademicChanges.join(', ')}.`
        });
      }
    }

    const validation = validateProfileInput(body);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.errors[0], errors: validation.errors });
    }

    const nextDistrict = body.homeDistrict ?? existingRow.home_district;
    const nextUpazila = body.homeUpazila ?? existingRow.home_upazila;
    let distanceInfo = {
      distanceKm: existingRow.distance_km != null ? Number(existingRow.distance_km) : null,
      distanceCategory: existingRow.distance_category || null
    };

    if (
      body.homeDistrict !== undefined ||
      body.homeUpazila !== undefined ||
      distanceInfo.distanceKm == null
    ) {
      distanceInfo = await calculateCampusDistance(nextDistrict, nextUpazila);
    }

    // Update users table (Personal name & contact phone)
    await query(
      `UPDATE users
       SET full_name = COALESCE($1, full_name),
           phone = COALESCE($2, phone)
       WHERE id = $3::uuid`,
      [body.name?.trim() || null, body.phone?.trim() || null, req.user.id]
    );

    const normalizedGender =
      body.gender && ['male', 'female', 'other'].includes(String(body.gender).toLowerCase())
        ? String(body.gender).toLowerCase()
        : existingRow.gender || 'male';

    const semesterVal =
      body.semester !== undefined && body.semester !== ''
        ? parseInt(body.semester, 10)
        : existingRow.semester || 1;
    const cgpaVal =
      body.cgpa !== undefined && body.cgpa !== ''
        ? Number(body.cgpa)
        : existingRow.cgpa != null
          ? Number(existingRow.cgpa)
          : 3.5;

    await query(
      `INSERT INTO student_profiles (
         user_id, department, program, batch, semester, cgpa, gender,
         home_division, home_district, home_upazila, post_office, postal_code, address,
         distance_km, distance_category,
         date_of_birth, blood_group, nid_or_birth_reg, nationality,
         emergency_contact_name, emergency_contact_phone,
         guardian_name, guardian_relationship, guardian_phone, guardian_occupation, guardian_address,
         income_band
       ) VALUES (
         $1::uuid, $2, $3, $4, $5, $6, $7::gender_type,
         $8, $9, $10, $11, $12, $13,
         $14, $15,
         $16::date, $17, $18, $19,
         $20, $21,
         $22, $23, $24, $25, $26,
         $27::income_band_type
       )
       ON CONFLICT (user_id) DO UPDATE SET
         department = CASE WHEN student_profiles.academic_data_locked THEN student_profiles.department ELSE EXCLUDED.department END,
         program = CASE WHEN student_profiles.academic_data_locked THEN student_profiles.program ELSE EXCLUDED.program END,
         batch = CASE WHEN student_profiles.academic_data_locked THEN student_profiles.batch ELSE EXCLUDED.batch END,
         semester = CASE WHEN student_profiles.academic_data_locked THEN student_profiles.semester ELSE EXCLUDED.semester END,
         cgpa = CASE WHEN student_profiles.academic_data_locked THEN student_profiles.cgpa ELSE EXCLUDED.cgpa END,
         gender = EXCLUDED.gender,
         home_division = EXCLUDED.home_division,
         home_district = EXCLUDED.home_district,
         home_upazila = EXCLUDED.home_upazila,
         post_office = EXCLUDED.post_office,
         postal_code = EXCLUDED.postal_code,
         address = EXCLUDED.address,
         distance_km = EXCLUDED.distance_km,
         distance_category = EXCLUDED.distance_category,
         date_of_birth = EXCLUDED.date_of_birth,
         blood_group = EXCLUDED.blood_group,
         nid_or_birth_reg = EXCLUDED.nid_or_birth_reg,
         nationality = EXCLUDED.nationality,
         emergency_contact_name = EXCLUDED.emergency_contact_name,
         emergency_contact_phone = EXCLUDED.emergency_contact_phone,
         guardian_name = EXCLUDED.guardian_name,
         guardian_relationship = EXCLUDED.guardian_relationship,
         guardian_phone = EXCLUDED.guardian_phone,
         guardian_occupation = EXCLUDED.guardian_occupation,
         guardian_address = EXCLUDED.guardian_address,
         income_band = EXCLUDED.income_band,
         updated_at = NOW()`,
      [
        req.user.id,
        body.department ?? existingRow.department ?? 'CSE',
        body.program ?? existingRow.program ?? 'B.Sc.',
        String(body.batch ?? existingRow.batch ?? '61'),
        semesterVal,
        cgpaVal,
        normalizedGender,
        body.homeDivision ?? existingRow.home_division ?? null,
        nextDistrict || 'Dhaka',
        nextUpazila || 'Savar',
        body.postOffice ?? existingRow.post_office ?? null,
        body.postalCode ?? existingRow.postal_code ?? null,
        body.address ?? existingRow.address ?? '',
        distanceInfo.distanceKm,
        distanceInfo.distanceCategory,
        body.dateOfBirth || existingRow.date_of_birth || null,
        body.bloodGroup ?? existingRow.blood_group ?? null,
        body.nidOrBirthReg ?? existingRow.nid_or_birth_reg ?? null,
        body.nationality ?? existingRow.nationality ?? 'Bangladeshi',
        body.emergencyContactName ?? existingRow.emergency_contact_name ?? null,
        body.emergencyContactPhone ?? existingRow.emergency_contact_phone ?? null,
        body.guardianName ?? existingRow.guardian_name ?? '',
        body.guardianRelationship ?? existingRow.guardian_relationship ?? null,
        body.guardianPhone ?? existingRow.guardian_phone ?? '',
        body.guardianOccupation ?? existingRow.guardian_occupation ?? null,
        body.guardianAddress ?? existingRow.guardian_address ?? null,
        body.incomeBand || existingRow.income_band || null
      ]
    );

    const updated = await getHydratedProfile(req.user.id);

    await recordAuditLog({
      action: 'STUDENT_PROFILE_UPDATED',
      target: updated.profile.email,
      user: updated.profile.name,
      role: updated.profile.role,
      actorId: req.user.id,
      entity: 'student_profiles',
      entityId: req.user.id,
      afterData: {
        completeness: updated.completeness.percentage,
        distanceKm: distanceInfo.distanceKm,
        distanceCategory: distanceInfo.distanceCategory
      },
      ipAddress: req.ip,
      justification: 'Student profile updated (FR-PROF-01)'
    });

    return res.json(updated);
  })
);

router.post(
  '/documents',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { docType, fileName, mimeType, dataBase64 } = req.body || {};
    if (!dataBase64 || typeof dataBase64 !== 'string') {
      return res.status(400).json({ error: 'File content (dataBase64) is required.' });
    }

    const base64Payload = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
    const buffer = Buffer.from(base64Payload, 'base64');

    const validation = validateDocumentUpload({
      docType,
      mimeType,
      sizeBytes: buffer.length
    });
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

    const userDir = path.join(UPLOAD_ROOT, req.user.id);
    fs.mkdirSync(userDir, { recursive: true });
    const fileKey = path.join(req.user.id, `${docType}.${ext}`);
    fs.writeFileSync(path.join(UPLOAD_ROOT, fileKey), buffer);
    const sha256Hash = computeSha256(buffer);

    const { rows } = await query(
      `INSERT INTO student_documents (user_id, doc_type, file_key, original_name, mime_type, size_bytes, sha256_hash)
       VALUES ($1::uuid, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id, doc_type) DO UPDATE
       SET file_key = EXCLUDED.file_key,
           original_name = EXCLUDED.original_name,
           mime_type = EXCLUDED.mime_type,
           size_bytes = EXCLUDED.size_bytes,
           sha256_hash = EXCLUDED.sha256_hash,
           version = student_documents.version + 1,
           uploaded_at = NOW()
       RETURNING *`,
      [req.user.id, docType, fileKey, fileName || `${docType}.${ext}`, mimeType, buffer.length, sha256Hash]
    );

    const docUrl = `/api/profile/documents/${rows[0].id}/file`;
    if (docType === 'profile_photo') {
      await query(
        'UPDATE student_profiles SET photo_url = $1, updated_at = NOW() WHERE user_id = $2::uuid',
        [docUrl, req.user.id]
      );
    }

    const hydrated = await getHydratedProfile(req.user.id);
    return res.status(201).json({
      document: {
        id: rows[0].id,
        docType: rows[0].doc_type,
        originalName: rows[0].original_name,
        mimeType: rows[0].mime_type,
        sizeBytes: rows[0].size_bytes,
        uploadedAt: rows[0].uploaded_at,
        url: docUrl
      },
      ...hydrated
    });
  })
);

router.get(
  '/documents/:docId/file',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      'SELECT * FROM student_documents WHERE id = $1::uuid LIMIT 1',
      [req.params.docId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    const doc = rows[0];
    const isOwner = doc.user_id === req.user.id;
    const isAuthorizedAdmin = ADMIN_VIEW_ROLES.includes(req.user.role);
    if (!isOwner && !isAuthorizedAdmin) {
      return res.status(403).json({ error: 'Access denied to private identity document.' });
    }

    const fullPath = path.join(UPLOAD_ROOT, doc.file_key);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Stored file not found on server.' });
    }

    res.setHeader('Content-Type', doc.mime_type);
    res.setHeader('Content-Disposition', `inline; filename="${doc.original_name}"`);
    return fs.createReadStream(fullPath).pipe(res);
  })
);

router.delete(
  '/documents/:docId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      'DELETE FROM student_documents WHERE id = $1::uuid AND user_id = $2::uuid RETURNING *',
      [req.params.docId, req.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Document not found.' });
    }
    const fullPath = path.join(UPLOAD_ROOT, rows[0].file_key);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
    if (rows[0].doc_type === 'profile_photo') {
      await query('UPDATE student_profiles SET photo_url = NULL WHERE user_id = $1::uuid', [
        req.user.id
      ]);
    }
    const hydrated = await getHydratedProfile(req.user.id);
    return res.json(hydrated);
  })
);

export default router;
