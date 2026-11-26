import { neonPool, withTransaction } from '../db/neonClient.js';
import { transitionApplicationStatusInTx } from './applicationStateMachine.js';

/**
 * Idempotently record a payment gateway callback/webhook using `gateway_txn_id`.
 *
 * Concurrency & idempotency guarantee:
 * - Uses `INSERT ... ON CONFLICT (gateway_txn_id) DO NOTHING RETURNING *`.
 * - If a duplicate callback arrives with the same `gateway_txn_id`, no second row is inserted
 *   and no downstream allocation/application state is double-credited.
 */
export async function recordIdempotentPayment(
  {
    allocationId,
    userId,
    feeType,
    amount,
    gateway,
    gatewayTxnId,
    status = 'success',
    actorId = null,
    ipAddress = null
  },
  poolOverride = neonPool
) {
  if (!gatewayTxnId) {
    throw new Error('gatewayTxnId is required for idempotent payment recording');
  }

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
         status
       )
       VALUES ($1, $2, $3::fee_type_enum, $4, $5, $6, $7::payment_status)
       ON CONFLICT (gateway_txn_id) DO NOTHING
       RETURNING *`,
      [allocationId, userId, feeType, amount, gateway, gatewayTxnId, status]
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
          status: payment.status
        }),
        ipAddress
      ]
    );

    // 4. If this is a successful confirmation fee payment, mark allocation as allocated
    let updatedAllocation = null;
    if (feeType === 'confirmation' && status === 'success') {
      const { rows: allocRows } = await client.query(
        `UPDATE allocations
         SET status = 'allocated',
             accepted_at = COALESCE(accepted_at, NOW()),
             updated_at = NOW()
         WHERE id = $1 AND status IN ('offered', 'accepted')
         RETURNING *`,
        [allocationId]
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
            reason: `Confirmation payment ${gatewayTxnId} verified via ${gateway}`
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
