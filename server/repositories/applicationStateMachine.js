import { neonPool, withTransaction } from '../db/neonClient.js';

export const APPLICATION_STATUSES = Object.freeze([
  'draft',
  'submitted',
  'under_verification',
  'correction_required',
  'verified',
  'scored_ranked',
  'shortlisted',
  'waitlisted',
  'seat_offered',
  'seat_accepted_payment',
  'allocated_checked_in',
  'rejected_ineligible',
  'offer_expired_declined'
]);

/**
 * Strict finite state machine for application lifecycle transitions.
 */
export const ALLOWED_APPLICATION_TRANSITIONS = Object.freeze({
  draft: ['submitted'],
  submitted: ['under_verification', 'rejected_ineligible'],
  under_verification: ['verified', 'correction_required', 'rejected_ineligible'],
  correction_required: ['submitted', 'under_verification', 'rejected_ineligible'],
  verified: ['scored_ranked', 'rejected_ineligible'],
  scored_ranked: ['shortlisted', 'waitlisted', 'rejected_ineligible'],
  shortlisted: ['seat_offered', 'waitlisted', 'rejected_ineligible'],
  waitlisted: ['shortlisted', 'seat_offered', 'offer_expired_declined'],
  seat_offered: ['seat_accepted_payment', 'offer_expired_declined'],
  seat_accepted_payment: ['allocated_checked_in', 'offer_expired_declined'],
  allocated_checked_in: [],
  rejected_ineligible: [],
  offer_expired_declined: []
});

export class InvalidApplicationTransitionError extends Error {
  constructor(fromStatus, toStatus) {
    super(`Invalid application status transition: '${fromStatus}' -> '${toStatus}'`);
    this.name = 'InvalidApplicationTransitionError';
    this.code = 'INVALID_STATUS_TRANSITION';
    this.fromStatus = fromStatus;
    this.toStatus = toStatus;
  }
}

export function canTransitionApplicationStatus(fromStatus, toStatus) {
  const allowed = ALLOWED_APPLICATION_TRANSITIONS[fromStatus];
  if (!allowed) return false;
  return allowed.includes(toStatus);
}

export function assertValidApplicationTransition(fromStatus, toStatus) {
  if (!APPLICATION_STATUSES.includes(toStatus)) {
    throw new InvalidApplicationTransitionError(fromStatus, toStatus);
  }
  if (!canTransitionApplicationStatus(fromStatus, toStatus)) {
    throw new InvalidApplicationTransitionError(fromStatus, toStatus);
  }
}

/**
 * Transition an application's status inside an existing transaction client,
 * enforcing the state machine and writing a before/after snapshot to audit_logs.
 */
export async function transitionApplicationStatusInTx(
  client,
  {
    applicationId,
    toStatus,
    actorId = null,
    actorRole = null,
    ipAddress = null,
    reason = null,
    totalScore = undefined,
    rank = undefined
  }
) {
  const { rows } = await client.query(
    'SELECT * FROM applications WHERE id = $1 FOR UPDATE',
    [applicationId]
  );

  if (rows.length === 0) {
    const err = new Error(`Application not found: ${applicationId}`);
    err.code = 'APPLICATION_NOT_FOUND';
    throw err;
  }

  const beforeRow = rows[0];
  assertValidApplicationTransition(beforeRow.status, toStatus);

  const submittedAtExpr = toStatus === 'submitted' ? 'COALESCE(submitted_at, NOW())' : 'submitted_at';
  const nextTotalScore = totalScore !== undefined ? totalScore : beforeRow.total_score;
  const nextRank = rank !== undefined ? rank : beforeRow.rank;

  const { rows: updatedRows } = await client.query(
    `UPDATE applications
     SET status = $2::application_status,
         submitted_at = ${submittedAtExpr},
         total_score = $3,
         rank = $4,
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [applicationId, toStatus, nextTotalScore, nextRank]
  );

  const afterRow = updatedRows[0];

  await client.query(
    `INSERT INTO audit_logs (actor_id, action, entity, entity_id, before_data, after_data, ip_address)
     VALUES ($1, $2, 'applications', $3, $4::jsonb, $5::jsonb, $6::inet)`,
    [
      actorId,
      `application.status.${toStatus}`,
      String(applicationId),
      JSON.stringify({
        status: beforeRow.status,
        total_score: beforeRow.total_score,
        rank: beforeRow.rank
      }),
      JSON.stringify({
        status: afterRow.status,
        total_score: afterRow.total_score,
        rank: afterRow.rank,
        reason
      }),
      ipAddress
    ]
  );

  await client.query(
    `INSERT INTO application_status_history (
       application_id, from_status, to_status, changed_by, actor_role, remarks
     ) VALUES ($1::uuid, $2, $3, $4::uuid, $5, $6)`,
    [applicationId, beforeRow.status, toStatus, actorId, actorRole, reason]
  );

  return { application: afterRow, previousStatus: beforeRow.status };
}

/**
 * Standalone transactional wrapper for application status transitions.
 */
export async function transitionApplicationStatus(params, poolOverride = neonPool) {
  return withTransaction(
    (client) => transitionApplicationStatusInTx(client, params),
    poolOverride
  );
}
