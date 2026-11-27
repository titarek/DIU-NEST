import crypto from 'node:crypto';
import { query } from '../db.js';

export function computeSha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Pure helper to evaluate duplicate hashes and duplicate NID/ID numbers.
 */
export function evaluateSuspiciousMatches({
  studentUserId,
  nidOrBirthReg,
  documents = [],
  otherDocuments = [],
  otherProfiles = []
}) {
  const flags = [];

  for (const doc of documents) {
    if (!doc.sha256Hash) continue;
    const dupDocs = otherDocuments.filter(
      (other) => other.userId !== studentUserId && other.sha256Hash === doc.sha256Hash
    );
    if (dupDocs.length > 0) {
      flags.push({
        documentId: doc.id || null,
        flagType: 'duplicate_document_hash',
        severity: 'high',
        reason: `Identical ${doc.docType} file (SHA-256 ${doc.sha256Hash.slice(0, 12)}...) uploaded by ${dupDocs.length} other student account(s).`,
        linkedRecordIds: dupDocs.map((d) => ({ userId: d.userId, documentId: d.id }))
      });
    }
  }

  if (nidOrBirthReg && String(nidOrBirthReg).trim()) {
    const normalizedNid = String(nidOrBirthReg).trim().toLowerCase();
    const dupProfiles = otherProfiles.filter(
      (p) =>
        p.userId !== studentUserId &&
        p.nidOrBirthReg &&
        String(p.nidOrBirthReg).trim().toLowerCase() === normalizedNid
    );
    if (dupProfiles.length > 0) {
      flags.push({
        documentId: null,
        flagType: 'duplicate_identity_number',
        severity: 'high',
        reason: `NID / Birth Registration number matches ${dupProfiles.length} other student profile(s).`,
        linkedRecordIds: dupProfiles.map((p) => ({ userId: p.userId }))
      });
    }
  }

  return flags;
}

/**
 * Detect and persist suspicious flags (duplicate SHA-256 hashes & duplicate NID) for an application.
 */
export async function detectAndFlagSuspiciousApplication({ applicationId, studentUserId }) {
  const [{ rows: myDocs }, { rows: otherDocs }, { rows: myProfile }, { rows: otherProfiles }] =
    await Promise.all([
      query(
        'SELECT id, user_id, doc_type, sha256_hash FROM student_documents WHERE user_id = $1::uuid',
        [studentUserId]
      ),
      query(
        'SELECT id, user_id, doc_type, sha256_hash FROM student_documents WHERE user_id <> $1::uuid AND sha256_hash IS NOT NULL',
        [studentUserId]
      ),
      query('SELECT nid_or_birth_reg FROM student_profiles WHERE user_id = $1::uuid', [
        studentUserId
      ]),
      query(
        'SELECT user_id, nid_or_birth_reg FROM student_profiles WHERE user_id <> $1::uuid AND nid_or_birth_reg IS NOT NULL',
        [studentUserId]
      )
    ]);

  const detected = evaluateSuspiciousMatches({
    studentUserId,
    nidOrBirthReg: myProfile[0]?.nid_or_birth_reg || null,
    documents: myDocs.map((d) => ({
      id: d.id,
      docType: d.doc_type,
      sha256Hash: d.sha256_hash
    })),
    otherDocuments: otherDocs.map((d) => ({
      id: d.id,
      userId: d.user_id,
      docType: d.doc_type,
      sha256Hash: d.sha256_hash
    })),
    otherProfiles: otherProfiles.map((p) => ({
      userId: p.user_id,
      nidOrBirthReg: p.nid_or_birth_reg
    }))
  });

  const inserted = [];
  for (const flag of detected) {
    const { rows: existing } = await query(
      `SELECT id FROM verification_flags
       WHERE application_id = $1::uuid AND flag_type = $2 AND status = 'open'
       LIMIT 1`,
      [applicationId, flag.flagType]
    );
    if (existing.length > 0) continue;

    const { rows } = await query(
      `INSERT INTO verification_flags (
         application_id, document_id, flag_type, severity, reason, linked_record_ids, status
       ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::jsonb, 'open')
       RETURNING *`,
      [
        applicationId,
        flag.documentId,
        flag.flagType,
        flag.severity,
        flag.reason,
        JSON.stringify(flag.linkedRecordIds)
      ]
    );
    inserted.push(rows[0]);
  }

  return inserted;
}
