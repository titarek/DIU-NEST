import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, optionalAuth, recordAuditLog } from '../middleware/auth.js';
import { recordIdempotentPayment } from '../repositories/index.js';

const router = Router();

function mapPaymentRow(r) {
  return {
    id: r.id,
    trxId: r.gateway_txn_id,
    allocationId: r.allocation_id,
    studentId: r.university_id,
    studentName: r.student_name,
    hallName: r.hall_name || 'DIU Residential Hall',
    amount: Number(r.amount),
    feeType: r.fee_type,
    purpose: `${r.fee_type.replace('_', ' ')} fee`,
    paymentMethod: r.gateway,
    paymentDate: r.created_at ? new Date(r.created_at).toISOString().substring(0, 16) : null,
    status: r.status
  };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { studentId } = req.query;
    const { rows } = await query(
      `SELECT p.*, u.university_id, u.full_name AS student_name, h.name AS hall_name
       FROM payments p
       INNER JOIN users u ON u.id = p.user_id
       LEFT JOIN allocations a ON a.id = p.allocation_id
       LEFT JOIN seats s ON s.id = a.seat_id
       LEFT JOIN rooms rm ON rm.id = s.room_id
       LEFT JOIN halls h ON h.id = rm.hall_id
       ORDER BY p.created_at DESC`
    );
    let payments = rows.map(mapPaymentRow);
    if (studentId) {
      payments = payments.filter((p) => p.studentId === studentId);
    }
    res.json({ payments });
  })
);

router.post(
  '/',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const gateway = body.method || body.gateway || 'bKash';
    const gatewayTxnId =
      body.gatewayTxnId ||
      body.trxId ||
      `TXN-${gateway.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)}-${Date.now().toString().slice(-6)}`;

    // Resolve user and allocation
    let userId = body.userId || req.user?.id || null;
    if (!userId && body.studentId) {
      const { rows: uRows } = await query(
        'SELECT id FROM users WHERE university_id = $1 LIMIT 1',
        [body.studentId]
      );
      userId = uRows[0]?.id || null;
    }

    let allocationId = body.allocationId || null;
    if (!allocationId && userId) {
      const { rows: aRows } = await query(
        `SELECT a.id
         FROM allocations a
         INNER JOIN applications app ON app.id = a.application_id
         WHERE app.student_id = $1::uuid
         ORDER BY a.created_at DESC
         LIMIT 1`,
        [userId]
      );
      allocationId = aRows[0]?.id || null;
    }

    if (!userId || !allocationId) {
      return res.status(400).json({ error: 'Valid student user and active seat allocation are required.' });
    }

    const validFeeTypes = ['confirmation', 'monthly_rent', 'deposit', 'fine'];
    const feeType = validFeeTypes.includes(body.feeType) ? body.feeType : 'confirmation';

    const result = await recordIdempotentPayment({
      allocationId,
      userId,
      feeType,
      amount: Number(body.amount || 3000),
      gateway,
      gatewayTxnId,
      status: 'success',
      actorId: req.user?.id || userId,
      ipAddress: req.ip
    });

    const { rows: joined } = await query(
      `SELECT p.*, u.university_id, u.full_name AS student_name, h.name AS hall_name
       FROM payments p
       INNER JOIN users u ON u.id = p.user_id
       LEFT JOIN allocations a ON a.id = p.allocation_id
       LEFT JOIN seats s ON s.id = a.seat_id
       LEFT JOIN rooms rm ON rm.id = s.room_id
       LEFT JOIN halls h ON h.id = rm.hall_id
       WHERE p.id = $1::uuid`,
      [result.payment.id]
    );

    res.status(result.duplicate ? 200 : 201).json({
      payment: mapPaymentRow(joined[0]),
      duplicate: result.duplicate
    });
  })
);

router.post(
  '/offline',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    if (!body.slipNumber?.trim() || !body.amount) {
      return res.status(400).json({ error: 'Bank deposit slip number and amount are required.' });
    }

    const gatewayTxnId = `SLIP-${body.slipNumber.trim().toUpperCase()}`;
    let userId = body.userId || req.user?.id || null;
    if (!userId && body.studentId) {
      const { rows: uRows } = await query('SELECT id FROM users WHERE university_id = $1 LIMIT 1', [
        body.studentId
      ]);
      userId = uRows[0]?.id || null;
    }

    let allocationId = body.allocationId || null;
    if (!allocationId && userId) {
      const { rows: aRows } = await query(
        `SELECT a.id FROM allocations a
         INNER JOIN applications app ON app.id = a.application_id
         WHERE app.student_id = $1::uuid
         ORDER BY a.created_at DESC LIMIT 1`,
        [userId]
      );
      allocationId = aRows[0]?.id || null;
    }

    if (!userId || !allocationId) {
      return res.status(400).json({ error: 'Valid student user and allocation are required.' });
    }

    const validFeeTypes = ['confirmation', 'monthly_rent', 'deposit', 'fine'];
    const feeType = validFeeTypes.includes(body.feeType) ? body.feeType : 'confirmation';

    const result = await recordIdempotentPayment({
      allocationId,
      userId,
      feeType,
      amount: Number(body.amount),
      gateway: body.bankName || 'Dutch-Bangla Bank Deposit',
      gatewayTxnId,
      status: 'pending',
      actorId: req.user?.id || userId,
      ipAddress: req.ip
    });

    const { rows: joined } = await query(
      `SELECT p.*, u.university_id, u.full_name AS student_name, h.name AS hall_name
       FROM payments p
       INNER JOIN users u ON u.id = p.user_id
       LEFT JOIN allocations a ON a.id = p.allocation_id
       LEFT JOIN seats s ON s.id = a.seat_id
       LEFT JOIN rooms rm ON rm.id = s.room_id
       LEFT JOIN halls h ON h.id = rm.hall_id
       WHERE p.id = $1::uuid`,
      [result.payment.id]
    );

    res.status(result.duplicate ? 200 : 201).json({
      payment: mapPaymentRow(joined[0]),
      duplicate: result.duplicate
    });
  })
);

router.patch(
  '/:id/verify',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const isApproved =
      req.body?.approved !== undefined
        ? Boolean(req.body.approved)
        : String(req.body?.decision || 'approved').toLowerCase() !== 'rejected';
    const nextStatus = isApproved ? 'success' : 'failed';

    const { rows } = await query(
      `UPDATE payments
       SET status = $1::payment_status, updated_at = NOW()
       WHERE id = $2::uuid
       RETURNING *`,
      [nextStatus, req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Payment record not found.' });
    }

    if (isApproved && rows[0].fee_type === 'confirmation' && rows[0].allocation_id) {
      await query(
        `UPDATE allocations
         SET status = 'allocated',
             accepted_at = COALESCE(accepted_at, NOW()),
             updated_at = NOW()
         WHERE id = $1::uuid AND status IN ('offered', 'accepted')`,
        [rows[0].allocation_id]
      );
    }

    await recordAuditLog({
      action: isApproved ? 'OFFLINE_PAYMENT_VERIFIED' : 'OFFLINE_PAYMENT_REJECTED',
      target: rows[0].gateway_txn_id,
      user: req.user?.name || 'Accounts Officer',
      role: req.user?.role || 'accounts_officer',
      actorId: req.user?.id || null,
      entity: 'payments',
      entityId: rows[0].id,
      ipAddress: req.ip,
      justification: `Status updated to ${nextStatus}`
    });

    const { rows: joined } = await query(
      `SELECT p.*, u.university_id, u.full_name AS student_name, h.name AS hall_name
       FROM payments p
       INNER JOIN users u ON u.id = p.user_id
       LEFT JOIN allocations a ON a.id = p.allocation_id
       LEFT JOIN seats s ON s.id = a.seat_id
       LEFT JOIN rooms rm ON rm.id = s.room_id
       LEFT JOIN halls h ON h.id = rm.hall_id
       WHERE p.id = $1::uuid`,
      [rows[0].id]
    );

    return res.json({ payment: mapPaymentRow(joined[0]) });
  })
);

export default router;
