import { neonPool, withTransaction } from '../db/neonClient.js';
import { transitionApplicationStatusInTx } from './applicationStateMachine.js';
import {
  DEFAULT_TRIMESTER_FEE_BDT,
  computeNextTrimesterPeriod,
  getTrimesterPeriod,
  isSeatPaymentActive,
  validateTrimesterPayment
} from '../../shared/trimester.js';

/**
 * Idempotently record a trimester payment gateway callback/webhook using `gateway_txn_id`.
 *
 * Concurrency & idempotency guarantee:
 * - Uses `INSERT ... ON CONFLICT (gateway_txn_id) DO NOTHING RETURNING *`.
 * - Automatically computes 4-month trimester period & seat validity dates.
 * - Updates allocation `seat_valid_until` and promotes offered/accepted allocations on success.
 */
export async function recordIdempotentPayment(
  {
    allocationId,
    userId,
    feeType = 'trimester_rent',
    amount,
    gateway,
    gatewayTxnId,
    status = 'success',
    trimesterName = null,
    paymentPeriodStart = null,
    paymentPeriodEnd = null,
    seatValidUntil = null,
    expectedTrimesterFee = 0,
    actorId = null,
    ipAddress = null
  },
  poolOverride = neonPool
) {
  if (!gatewayTxnId) {
    throw new Error('gatewayTxnId is required for idempotent payment recording');
  }

  const validation = validateTrimesterPayment({
    amount,
    expectedTrimesterFee,
    feeType,
    trimesterName
  });
  if (!validation.valid) {
    const err = new Error(validation.errors[0]);
    err.statusCode = 400;
    err.code = 'INVALID_TRIMESTER_PAYMENT';
    throw err;
  }

  const period =
    paymentPeriodStart && paymentPeriodEnd
      ? {
          trimesterName: trimesterName || getTrimesterPeriod(paymentPeriodStart).trimesterName,
          paymentPeriodStart,
          paymentPeriodEnd,
          seatValidUntil: seatValidUntil || paymentPeriodEnd
        }
      : getTrimesterPeriod(new Date(), trimesterName);

  return withTransaction(async (client) => {
    // 1. Attempt idempotent insert keyed by unique gateway_txn_id
    const { rows: insertedRows } = await client.query(
      `INSERT INTO payments (
         allocation_id,
         user_id,
         fee_type,
         amount,
         gateway,
         gateway_txn_id,
         status,
         trimester_name,
         payment_period_start,
         payment_period_end,
         seat_valid_until
       )
       VALUES ($1, $2, $3::fee_type_enum, $4, $5, $6, $7::payment_status, $8, $9::date, $10::date, $11::date)
       ON CONFLICT (gateway_txn_id) DO NOTHING
       RETURNING *`,
      [
        allocationId,
        userId,
        feeType,
        amount,
        gateway,
        gatewayTxnId,
        status,
        period.trimesterName,
        period.paymentPeriodStart,
        period.paymentPeriodEnd,
        period.seatValidUntil
      ]
    );

    // 2. Duplicate callback detected — return existing record without side effects
    if (insertedRows.length === 0) {
      const { rows: existingRows } = await client.query(
        'SELECT * FROM payments WHERE gateway_txn_id = $1',
        [gatewayTxnId]
      );
      return {
        payment: existingRows[0] || null,
        duplicate: true
      };
    }

    const payment = insertedRows[0];

    // 3. Log new payment in append-only audit_logs
    await client.query(
      `INSERT INTO audit_logs (actor_id, action, entity, entity_id, before_data, after_data, ip_address)
       VALUES ($1, 'payment.recorded', 'payments', $2, NULL, $3::jsonb, $4::inet)`,
      [
        actorId || userId,
        String(payment.id),
        JSON.stringify({
          allocation_id: payment.allocation_id,
          user_id: payment.user_id,
          fee_type: payment.fee_type,
          amount: payment.amount,
          gateway: payment.gateway,
          gateway_txn_id: payment.gateway_txn_id,
          status: payment.status,
          trimester_name: payment.trimester_name || period.trimesterName,
          seat_valid_until: payment.seat_valid_until || period.seatValidUntil
        }),
        ipAddress
      ]
    );

    // 4. If this is a successful trimester/confirmation payment, update allocation validity & status
    let updatedAllocation = null;
    if (['confirmation', 'trimester_rent', 'trimester_renewal'].includes(feeType) && status === 'success') {
      const { rows: allocRows } = await client.query(
        `UPDATE allocations
         SET status = CASE WHEN status IN ('offered', 'accepted') THEN 'allocated'::allocation_status ELSE status END,
             accepted_at = COALESCE(accepted_at, NOW()),
             current_trimester = $2,
             seat_valid_until = $3::date,
             last_payment_id = $4::uuid,
             updated_at = NOW()
         WHERE id = $1 AND status IN ('offered', 'accepted', 'allocated', 'checked_in')
         RETURNING *`,
        [allocationId, period.trimesterName, period.seatValidUntil, payment.id]
      );

      if (allocRows.length > 0) {
        updatedAllocation = allocRows[0];
        const { rows: appRows } = await client.query(
          'SELECT status FROM applications WHERE id = $1::uuid',
          [updatedAllocation.application_id]
        );
        if (appRows[0]?.status === 'seat_offered') {
          await transitionApplicationStatusInTx(client, {
            applicationId: updatedAllocation.application_id,
            toStatus: 'seat_accepted_payment',
            actorId: actorId || userId,
            ipAddress,
            reason: `Trimester payment ${gatewayTxnId} (${period.trimesterName}) verified via ${gateway}`
          });
        }
      }
    }

    return {
      payment,
      allocation: updatedAllocation,
      duplicate: false
    };
  }, poolOverride);
}

/**
 * Renews an active or expired seat allocation for the next 4-month trimester
 * only after validating and recording the full trimester renewal payment.
 */
export async function renewSeatTrimester(
  {
    allocationId,
    userId,
    amount = DEFAULT_TRIMESTER_FEE_BDT,
    expectedTrimesterFee = DEFAULT_TRIMESTER_FEE_BDT,
    gateway = 'bKash',
    gatewayTxnId,
    trimesterName = null,
    actorId = null,
    ipAddress = null
  },
  poolOverride = neonPool
) {
  const { rows: allocRows } = await poolOverride.query(
    `SELECT al.id, al.status, al.seat_valid_until, al.current_trimester, app.student_id
     FROM allocations al
     INNER JOIN applications app ON app.id = al.application_id
     WHERE al.id = $1::uuid
     LIMIT 1`,
    [allocationId]
  );

  if (allocRows.length === 0) {
    const err = new Error('Seat allocation not found for trimester renewal.');
    err.statusCode = 404;
    err.code = 'ALLOCATION_NOT_FOUND';
    throw err;
  }

  const alloc = allocRows[0];
  if (userId && alloc.student_id !== userId) {
    const err = new Error('Allocation does not belong to the specified student.');
    err.statusCode = 403;
    err.code = 'ALLOCATION_OWNERSHIP_MISMATCH';
    throw err;
  }

  const nextPeriod = computeNextTrimesterPeriod(alloc.seat_valid_until, trimesterName);

  return recordIdempotentPayment(
    {
      allocationId,
      userId: userId || alloc.student_id,
      feeType: 'trimester_renewal',
      amount,
      expectedTrimesterFee,
      gateway,
      gatewayTxnId,
      status: 'success',
      trimesterName: nextPeriod.trimesterName,
      paymentPeriodStart: nextPeriod.paymentPeriodStart,
      paymentPeriodEnd: nextPeriod.paymentPeriodEnd,
      seatValidUntil: nextPeriod.seatValidUntil,
      actorId,
      ipAddress
    },
    poolOverride
  );
}

/**
 * Validates that a seat allocation has a successful, non-expired trimester payment
 * before allowing seat confirmation or check-in.
 */
export async function assertPaidTrimesterForAllocation(allocationId, poolOverride = neonPool) {
  const { rows } = await poolOverride.query(
    `SELECT al.id, al.seat_valid_until, al.current_trimester,
            p.id AS payment_id, p.status AS payment_status, p.seat_valid_until AS payment_valid_until
     FROM allocations al
     LEFT JOIN payments p ON p.allocation_id = al.id
       AND p.status = 'success'
       AND p.fee_type IN ('confirmation', 'trimester_rent', 'trimester_renewal')
     WHERE al.id = $1::uuid
     ORDER BY p.seat_valid_until DESC NULLS LAST, p.created_at DESC
     LIMIT 1`,
    [allocationId]
  );

  if (rows.length === 0) {
    const err = new Error('Allocation not found.');
    err.statusCode = 404;
    err.code = 'ALLOCATION_NOT_FOUND';
    throw err;
  }

  const row = rows[0];
  const validUntil = row.seat_valid_until || row.payment_valid_until;
  if (!row.payment_id || !isSeatPaymentActive(validUntil)) {
    const err = new Error(
      'Active trimester payment is required before seat allocation or check-in. Please complete full 4-month trimester payment first.'
    );
    err.statusCode = 400;
    err.code = 'TRIMESTER_PAYMENT_REQUIRED';
    throw err;
  }

  return { validUntil, trimesterName: row.current_trimester };
}
