import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, optionalAuth, recordAuditLog } from '../middleware/auth.js';
import {
  recordIdempotentPayment,
  renewSeatTrimester
} from '../repositories/index.js';
import {
  DEFAULT_TRIMESTER_FEE_BDT,
  getOccupancyPaymentStatus,
  getTrimesterPeriod,
  isSeatPaymentActive,
  toIsoDate
} from '../../shared/trimester.js';

const router = Router();

const PAYMENT_SELECT_SQL = `
  SELECT p.*,
         u.university_id,
         u.full_name AS student_name,
         h.name AS hall_name,
         h.trimester_fee_bdt,
         rm.room_no,
         s.seat_no
  FROM payments p
  INNER JOIN users u ON u.id = p.user_id
  LEFT JOIN allocations a ON a.id = p.allocation_id
  LEFT JOIN seats s ON s.id = a.seat_id
  LEFT JOIN rooms rm ON rm.id = s.room_id
  LEFT JOIN halls h ON h.id = rm.hall_id
`;

function mapPaymentRow(r) {
  const periodFallback = getTrimesterPeriod(r.created_at || new Date());
  const trimesterName = r.trimester_name || periodFallback.trimesterName;
  const paymentPeriodStart = toIsoDate(r.payment_period_start) || periodFallback.paymentPeriodStart;
  const paymentPeriodEnd = toIsoDate(r.payment_period_end) || periodFallback.paymentPeriodEnd;
  const seatValidUntil = toIsoDate(r.seat_valid_until) || paymentPeriodEnd;
  const seatLabel = r.room_no && r.seat_no ? `Rm ${r.room_no} (${r.seat_no})` : r.seat_no || 'Pending Seat';

  return {
    id: r.id,
    trxId: r.gateway_txn_id,
    receiptNumber: `DIU-REC-${String(r.gateway_txn_id || r.id).slice(-8).toUpperCase()}`,
    allocationId: r.allocation_id,
    studentId: r.university_id,
    studentName: r.student_name,
    hallName: r.hall_name || 'DIU Residential Hall',
    seatNo: r.seat_no || null,
    roomNo: r.room_no || null,
    seatLabel,
    trimesterName,
    paymentPeriodStart,
    paymentPeriodEnd,
    seatValidUntil,
    isPeriodActive: r.status === 'success' && isSeatPaymentActive(seatValidUntil),
    occupancyStatus: r.status === 'success' ? getOccupancyPaymentStatus(seatValidUntil) : 'unpaid',
    amount: Number(r.amount),
    feeType: r.fee_type,
    purpose: `${String(r.fee_type || 'trimester_rent').replace(/_/g, ' ')} (${trimesterName})`,
    paymentMethod: r.gateway,
    paymentDate: r.created_at ? new Date(r.created_at).toISOString().substring(0, 16) : null,
    status: r.status
  };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { studentId, trimester } = req.query;
    const { rows } = await query(`${PAYMENT_SELECT_SQL} ORDER BY p.created_at DESC`);
    let payments = rows.map(mapPaymentRow);
    if (studentId) {
      payments = payments.filter((p) => p.studentId === studentId);
    }
    if (trimester) {
      payments = payments.filter((p) => p.trimesterName === trimester);
    }
    res.json({ payments });
  })
);

router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const { rows: allocRows } = await query(
      `SELECT al.id AS allocation_id,
              al.status AS allocation_status,
              al.current_trimester,
              al.seat_valid_until,
              u.university_id AS student_id,
              u.full_name AS student_name,
              h.name AS hall_name,
              rm.room_no,
              s.seat_no
       FROM allocations al
       INNER JOIN applications app ON app.id = al.application_id
       INNER JOIN users u ON u.id = app.student_id
       LEFT JOIN seats s ON s.id = al.seat_id
       LEFT JOIN rooms rm ON rm.id = s.room_id
       LEFT JOIN halls h ON h.id = rm.hall_id
       WHERE al.status IN ('offered', 'accepted', 'allocated', 'checked_in')
       ORDER BY al.seat_valid_until ASC NULLS LAST`
    );

    const activePaidStudents = [];
    const expiredStudents = [];
    const upcomingExpirations = [];
    const unpaidStudents = [];

    for (const row of allocRows) {
      const occupancyStatus = getOccupancyPaymentStatus(row.seat_valid_until);
      const item = {
        allocationId: row.allocation_id,
        allocationStatus: row.allocation_status,
        studentId: row.student_id,
        studentName: row.student_name,
        hallName: row.hall_name || 'DIU Residential Hall',
        roomNo: row.room_no || null,
        seatNo: row.seat_no || null,
        trimesterName: row.current_trimester || null,
        seatValidUntil: toIsoDate(row.seat_valid_until),
        occupancyStatus
      };
      if (occupancyStatus === 'active') {
        activePaidStudents.push(item);
      } else if (occupancyStatus === 'expiring_soon') {
        activePaidStudents.push(item);
        upcomingExpirations.push(item);
      } else if (occupancyStatus === 'expired') {
        expiredStudents.push(item);
      } else {
        unpaidStudents.push(item);
      }
    }

    const { rows: trimesterRows } = await query(
      `SELECT COALESCE(trimester_name, 'Unassigned') AS trimester_name,
              COUNT(*)::int AS total_transactions,
              COUNT(*) FILTER (WHERE status = 'success')::int AS successful_count,
              COALESCE(SUM(amount) FILTER (WHERE status = 'success'), 0)::numeric AS total_collected
       FROM payments
       GROUP BY COALESCE(trimester_name, 'Unassigned')
       ORDER BY MAX(created_at) DESC`
    );

    res.json({
      activePaidCount: activePaidStudents.length,
      expiredCount: expiredStudents.length,
      upcomingExpirationsCount: upcomingExpirations.length,
      unpaidCount: unpaidStudents.length,
      activePaidStudents,
      expiredStudents,
      upcomingExpirations,
      unpaidStudents,
      trimesterReports: trimesterRows.map((r) => ({
        trimesterName: r.trimester_name,
        totalTransactions: r.total_transactions,
        successfulCount: r.successful_count,
        totalCollected: Number(r.total_collected)
      }))
    });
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

    let userId = body.userId || req.user?.id || null;
    if (!userId && body.studentId) {
      const { rows: uRows } = await query(
        'SELECT id FROM users WHERE university_id = $1 LIMIT 1',
        [body.studentId]
      );
      userId = uRows[0]?.id || null;
    }

    let allocationId = body.allocationId || null;
    let hallTrimesterFee = DEFAULT_TRIMESTER_FEE_BDT;

    if (userId) {
      const { rows: aRows } = await query(
        `SELECT a.id, COALESCE(h.trimester_fee_bdt, h.fixed_rent_bdt, 18000) AS hall_fee
         FROM allocations a
         INNER JOIN applications app ON app.id = a.application_id
         LEFT JOIN seats s ON s.id = a.seat_id
         LEFT JOIN rooms rm ON rm.id = s.room_id
         LEFT JOIN halls h ON h.id = rm.hall_id
         WHERE app.student_id = $1::uuid
           ${allocationId ? 'AND a.id = $2::uuid' : ''}
         ORDER BY a.created_at DESC
         LIMIT 1`,
        allocationId ? [userId, allocationId] : [userId]
      );
      if (aRows.length > 0) {
        allocationId = allocationId || aRows[0].id;
        hallTrimesterFee = Number(aRows[0].hall_fee) || DEFAULT_TRIMESTER_FEE_BDT;
      }
    }

    if (!userId || !allocationId) {
      return res.status(400).json({ error: 'Valid student user and active seat allocation are required.' });
    }

    const validFeeTypes = ['confirmation', 'trimester_rent', 'trimester_renewal', 'deposit', 'fine'];
    if (body.feeType === 'monthly_rent') {
      return res.status(400).json({
        error: 'Monthly payments are no longer accepted. A full 4-month trimester payment is required.'
      });
    }
    const feeType = validFeeTypes.includes(body.feeType) ? body.feeType : 'trimester_rent';
    const amount = Number(body.amount ?? hallTrimesterFee);
    const expectedTrimesterFee = ['trimester_rent', 'trimester_renewal'].includes(feeType) ? hallTrimesterFee : 0;

    const result = await recordIdempotentPayment({
      allocationId,
      userId,
      feeType,
      amount,
      expectedTrimesterFee,
      gateway,
      gatewayTxnId,
      trimesterName: body.trimesterName || null,
      paymentPeriodStart: body.paymentPeriodStart || null,
      paymentPeriodEnd: body.paymentPeriodEnd || null,
      seatValidUntil: body.seatValidUntil || null,
      status: 'success',
      actorId: req.user?.id || userId,
      ipAddress: req.ip
    });

    const { rows: joined } = await query(`${PAYMENT_SELECT_SQL} WHERE p.id = $1::uuid`, [
      result.payment.id
    ]);

    res.status(result.duplicate ? 200 : 201).json({
      payment: mapPaymentRow(joined[0]),
      duplicate: result.duplicate
    });
  })
);

router.post(
  '/renew',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const gateway = body.method || body.gateway || 'bKash';
    const gatewayTxnId =
      body.gatewayTxnId ||
      body.trxId ||
      `REN-${gateway.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)}-${Date.now().toString().slice(-6)}`;

    let userId = body.userId || req.user?.id || null;
    if (!userId && body.studentId) {
      const { rows: uRows } = await query(
        'SELECT id FROM users WHERE university_id = $1 LIMIT 1',
        [body.studentId]
      );
      userId = uRows[0]?.id || null;
    }

    let allocationId = body.allocationId || null;
    let hallTrimesterFee = DEFAULT_TRIMESTER_FEE_BDT;
    if (userId) {
      const { rows: aRows } = await query(
        `SELECT a.id, COALESCE(h.trimester_fee_bdt, h.fixed_rent_bdt, 18000) AS hall_fee
         FROM allocations a
         INNER JOIN applications app ON app.id = a.application_id
         LEFT JOIN seats s ON s.id = a.seat_id
         LEFT JOIN rooms rm ON rm.id = s.room_id
         LEFT JOIN halls h ON h.id = rm.hall_id
         WHERE app.student_id = $1::uuid
           AND a.status IN ('offered', 'accepted', 'allocated', 'checked_in')
         ORDER BY a.created_at DESC
         LIMIT 1`,
        [userId]
      );
      if (aRows.length > 0) {
        allocationId = allocationId || aRows[0].id;
        hallTrimesterFee = Number(aRows[0].hall_fee) || DEFAULT_TRIMESTER_FEE_BDT;
      }
    }

    if (!userId || !allocationId) {
      return res.status(400).json({ error: 'Valid student user and seat allocation are required for trimester renewal.' });
    }

    const amount = Number(body.amount ?? hallTrimesterFee);
    const result = await renewSeatTrimester({
      allocationId,
      userId,
      amount,
      expectedTrimesterFee: hallTrimesterFee,
      gateway,
      gatewayTxnId,
      trimesterName: body.trimesterName || null,
      actorId: req.user?.id || userId,
      ipAddress: req.ip
    });

    const { rows: joined } = await query(`${PAYMENT_SELECT_SQL} WHERE p.id = $1::uuid`, [
      result.payment.id
    ]);

    res.status(result.duplicate ? 200 : 201).json({
      payment: mapPaymentRow(joined[0]),
      allocation: result.allocation || null,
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
    let hallTrimesterFee = DEFAULT_TRIMESTER_FEE_BDT;
    if (userId) {
      const { rows: aRows } = await query(
        `SELECT a.id, COALESCE(h.trimester_fee_bdt, h.fixed_rent_bdt, 18000) AS hall_fee
         FROM allocations a
         INNER JOIN applications app ON app.id = a.application_id
         LEFT JOIN seats s ON s.id = a.seat_id
         LEFT JOIN rooms rm ON rm.id = s.room_id
         LEFT JOIN halls h ON h.id = rm.hall_id
         WHERE app.student_id = $1::uuid
         ORDER BY a.created_at DESC LIMIT 1`,
        [userId]
      );
      if (aRows.length > 0) {
        allocationId = allocationId || aRows[0].id;
        hallTrimesterFee = Number(aRows[0].hall_fee) || DEFAULT_TRIMESTER_FEE_BDT;
      }
    }

    if (!userId || !allocationId) {
      return res.status(400).json({ error: 'Valid student user and allocation are required.' });
    }

    if (body.feeType === 'monthly_rent') {
      return res.status(400).json({
        error: 'Monthly payments are no longer accepted. A full 4-month trimester payment is required.'
      });
    }
    const validFeeTypes = ['confirmation', 'trimester_rent', 'trimester_renewal', 'deposit', 'fine'];
    const feeType = validFeeTypes.includes(body.feeType) ? body.feeType : 'trimester_rent';
    const expectedTrimesterFee = ['trimester_rent', 'trimester_renewal'].includes(feeType) ? hallTrimesterFee : 0;

    const result = await recordIdempotentPayment({
      allocationId,
      userId,
      feeType,
      amount: Number(body.amount),
      expectedTrimesterFee,
      gateway: body.bankName || 'Dutch-Bangla Bank Deposit',
      gatewayTxnId,
      trimesterName: body.trimesterName || null,
      status: 'pending',
      actorId: req.user?.id || userId,
      ipAddress: req.ip
    });

    const { rows: joined } = await query(`${PAYMENT_SELECT_SQL} WHERE p.id = $1::uuid`, [
      result.payment.id
    ]);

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
    if (rows.length === 0) return res.status(404).json({ error: 'Payment not found.' });

    const updatedPayment = rows[0];
    if (isApproved && updatedPayment.allocation_id) {
      const period = getTrimesterPeriod(updatedPayment.created_at || new Date(), updatedPayment.trimester_name);
      await query(
        `UPDATE allocations
         SET status = CASE WHEN status IN ('offered', 'accepted') THEN 'allocated'::allocation_status ELSE status END,
             accepted_at = COALESCE(accepted_at, NOW()),
             current_trimester = COALESCE($2, current_trimester),
             seat_valid_until = COALESCE($3::date, seat_valid_until),
             last_payment_id = $4::uuid,
             updated_at = NOW()
         WHERE id = $1::uuid`,
        [
          updatedPayment.allocation_id,
          updatedPayment.trimester_name || period.trimesterName,
          updatedPayment.seat_valid_until || period.seatValidUntil,
          updatedPayment.id
        ]
      );
    }

    await recordAuditLog({
      action: isApproved ? 'OFFLINE_PAYMENT_APPROVED' : 'OFFLINE_PAYMENT_REJECTED',
      target: updatedPayment.gateway_txn_id,
      user: req.user?.name || 'Accounts Officer',
      role: req.user?.role || 'accounts_officer',
      actorId: req.user?.id || null,
      entity: 'payments',
      entityId: updatedPayment.id,
      ipAddress: req.ip,
      justification: `Offline bank deposit ${isApproved ? 'verified' : 'rejected'} for trimester ${updatedPayment.trimester_name || ''}`
    });

    const { rows: joined } = await query(`${PAYMENT_SELECT_SQL} WHERE p.id = $1::uuid`, [
      updatedPayment.id
    ]);

    res.json({ payment: mapPaymentRow(joined[0]) });
  })
);

export default router;
