import test from 'node:test';
import assert from 'node:assert/strict';

import { validateDocumentReviewInput } from '../server/routes/verification.js';
import {
  computeSha256,
  evaluateSuspiciousMatches
} from '../server/services/fraudDetectionService.js';
import { requireRole } from '../server/middleware/auth.js';

test('validateDocumentReviewInput requires remarks for rejected and needs_correction', () => {
  assert.equal(validateDocumentReviewInput({ status: 'approved', remarks: '' }).valid, true);
  assert.equal(validateDocumentReviewInput({ status: 'rejected', remarks: '' }).valid, false);
  assert.equal(validateDocumentReviewInput({ status: 'needs_correction', remarks: '   ' }).valid, false);
  assert.equal(
    validateDocumentReviewInput({ status: 'needs_correction', remarks: 'ID photo is blurry' }).valid,
    true
  );
  assert.equal(
    validateDocumentReviewInput({ status: 'invalid_status', remarks: 'ok' }).valid,
    false
  );
});

test('evaluateSuspiciousMatches detects duplicate SHA-256 hashes and duplicate NID across different students', () => {
  const hash = computeSha256(Buffer.from('identical-id-card-bytes'));

  const flags = evaluateSuspiciousMatches({
    studentUserId: 'student-a',
    nidOrBirthReg: '19992612345678901',
    documents: [{ id: 'doc-1', docType: 'student_id_card', sha256Hash: hash }],
    otherDocuments: [
      { id: 'doc-99', userId: 'student-b', docType: 'student_id_card', sha256Hash: hash },
      { id: 'doc-1', userId: 'student-a', docType: 'student_id_card', sha256Hash: hash }
    ],
    otherProfiles: [{ userId: 'student-c', nidOrBirthReg: '19992612345678901' }]
  });

  assert.equal(flags.length, 2);
  assert.equal(flags[0].flagType, 'duplicate_document_hash');
  assert.equal(flags[0].severity, 'high');
  assert.equal(flags[0].linkedRecordIds[0].userId, 'student-b');
  assert.equal(flags[1].flagType, 'duplicate_identity_number');
  assert.equal(flags[1].linkedRecordIds[0].userId, 'student-c');
});

test('requireRole enforces RBAC so students cannot access verifier endpoints', () => {
  const middleware = requireRole('verification_officer', 'hall_admin', 'provost', 'super_admin');
  let statusCode = 200;
  let body = null;
  let nextCalled = false;

  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    }
  };

  middleware({ user: { id: 'u1', role: 'student' } }, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(statusCode, 403);
  assert.match(body.error, /Insufficient permissions/);

  statusCode = 200;
  nextCalled = false;
  middleware({ user: { id: 'u2', role: 'verification_officer' } }, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal(statusCode, 200);
});
