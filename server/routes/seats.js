import { Router } from 'express';
import { query, withTransaction } from '../db.js';
import {
  asyncHandler,
  requireAuth,
  requireRole,
  recordAuditLog
} from '../middleware/auth.js';
import { getOccupancyPaymentStatus, isSeatPaymentActive, toIsoDate } from '../../shared/trimester.js';

const HALL_ADMIN_ROLES = ['hall_admin', 'warden', 'provost', 'super_admin'];
const router = Router();

export function canAddSeatToRoom(currentSeatCount, roomCapacity) {
  return Number(currentSeatCount) < Number(roomCapacity);
}

// ============================================================================
// FR-SEAT-08: Real-Time Occupancy Inventory (Filterable + Counters)
// ============================================================================
router.get(
  '/inventory',
  requireAuth,
  requireRole(...HALL_ADMIN_ROLES),
  asyncHandler(async (req, res) => {
    const { hallId = '', floorNo = '', roomType = '', status = '' } = req.query;

    const [{ rows: hallRows }, { rows: floorRows }, { rows: roomRows }, { rows: seatRows }] =
      await Promise.all([
        query('SELECT * FROM halls ORDER BY name ASC'),
        query('SELECT * FROM floors ORDER BY hall_id, floor_no ASC'),
        query('SELECT * FROM rooms ORDER BY hall_id, floor_no ASC, room_no ASC'),
        query(
          `SELECT s.*, r.hall_id, r.floor_no, r.room_no, r.room_type, r.monthly_rent, r.trimester_rent, r.capacity AS room_capacity,
                  r.status AS room_status, h.name AS hall_name, h.code AS hall_code,
                  al.id AS allocation_id, al.status AS allocation_status, al.check_in_date,
                  al.current_trimester, al.seat_valid_until,
                  u.id AS occupant_user_id, u.university_id AS occupant_student_id, u.full_name AS occupant_name
           FROM seats s
           INNER JOIN rooms r ON r.id = s.room_id
           INNER JOIN halls h ON h.id = r.hall_id
           LEFT JOIN allocations al ON al.seat_id = s.id AND al.status IN ('offered', 'accepted', 'allocated', 'checked_in')
           LEFT JOIN applications app ON app.id = al.application_id
           LEFT JOIN users u ON u.id = app.student_id
           ORDER BY h.name ASC, r.floor_no ASC, r.room_no ASC, s.seat_no ASC`
        )
      ]);

    const filteredSeats = seatRows.filter((s) => {
      if (hallId && s.hall_id !== hallId) return false;
      if (floorNo !== '' && String(s.floor_no) !== String(floorNo)) return false;
      if (roomType && s.room_type.toLowerCase() !== String(roomType).toLowerCase()) return false;
      if (status && s.status !== status) return false;
      return true;
    });

    const summary = {
      total: filteredSeats.length,
      available: filteredSeats.filter((s) => s.status === 'available').length,
      reserved: filteredSeats.filter((s) => s.status === 'reserved').length,
      occupied: filteredSeats.filter((s) => s.status === 'occupied').length,
      maintenance: filteredSeats.filter((s) => s.status === 'maintenance').length
    };
    summary.occupancyRate =
      summary.total > 0
        ? Number((((summary.occupied + summary.reserved) / summary.total) * 100).toFixed(1))
        : 0;

    return res.json({
      summary,
      halls: hallRows,
      floors: floorRows,
      rooms: roomRows,
      seats: filteredSeats.map((s) => ({
        id: s.id,
        roomId: s.room_id,
        hallId: s.hall_id,
        hallName: s.hall_name,
        hallCode: s.hall_code,
        floorNo: s.floor_no,
        roomNo: s.room_no,
        roomType: s.room_type,
        trimesterRent: Number(s.trimester_rent ?? (s.monthly_rent ? Number(s.monthly_rent) * 4 : 18000)),
        roomStatus: s.room_status,
        seatNo: s.seat_no,
        status: s.status,
        maintenanceReason: s.maintenance_reason,
        maintenanceUntil: s.maintenance_until,
        allocationId: s.allocation_id,
        allocationStatus: s.allocation_status,
        checkInDate: s.check_in_date,
        currentTrimester: s.current_trimester || null,
        seatValidUntil: toIsoDate(s.seat_valid_until),
        isPaymentActive: s.allocation_id ? isSeatPaymentActive(s.seat_valid_until) : false,
        occupancyPaymentStatus: s.allocation_id ? getOccupancyPaymentStatus(s.seat_valid_until) : null,
        occupant: s.occupant_name
          ? {
              userId: s.occupant_user_id,
              studentId: s.occupant_student_id,
              name: s.occupant_name
            }
          : null
      }))
    });
  })
);

// ============================================================================
// FR-SEAT-01: Hall > Floor > Room > Seat Hierarchy CRUD & Bulk Creation
// ============================================================================
router.post(
  '/halls',
  requireAuth,
  requireRole(...HALL_ADMIN_ROLES),
  asyncHandler(async (req, res) => {
    const { name, code, genderType = 'male', capacity = 200, description = '' } = req.body || {};
    if (!name?.trim()) return res.status(400).json({ error: 'Hall name is required.' });
    const { rows } = await query(
      `INSERT INTO halls (name, code, gender_type, capacity, description, status)
       VALUES ($1, $2, $3::hall_gender_type, $4, $5, 'active')
       RETURNING *`,
      [name.trim(), code?.trim() || null, genderType, Number(capacity), description || null]
    );
    return res.status(201).json({ hall: rows[0] });
  })
);

router.post(
  '/floors',
  requireAuth,
  requireRole(...HALL_ADMIN_ROLES),
  asyncHandler(async (req, res) => {
    const { hallId, floorNo, label } = req.body || {};
    if (!hallId || floorNo == null) {
      return res.status(400).json({ error: 'hallId and floorNo are required.' });
    }
    const { rows } = await query(
      `INSERT INTO floors (hall_id, floor_no, label)
       VALUES ($1::uuid, $2, $3)
       ON CONFLICT (hall_id, floor_no) DO UPDATE SET label = EXCLUDED.label
       RETURNING *`,
      [hallId, Number(floorNo), label?.trim() || `Floor ${floorNo}`]
    );
    return res.status(201).json({ floor: rows[0] });
  })
);

router.post(
  '/rooms/bulk',
  requireAuth,
  requireRole(...HALL_ADMIN_ROLES),
  asyncHandler(async (req, res) => {
    const {
      hallId,
      floorNo = 1,
      floorLabel,
      roomNumbers = [],
      roomType = 'quad',
      capacity = 4,
      trimesterRent = 18000
    } = req.body || {};

    if (!hallId || !Array.isArray(roomNumbers) || roomNumbers.length === 0) {
      return res.status(400).json({ error: 'hallId and non-empty roomNumbers array are required.' });
    }

    const created = await withTransaction(async (client) => {
      const { rows: floorRows } = await client.query(
        `INSERT INTO floors (hall_id, floor_no, label)
         VALUES ($1::uuid, $2, $3)
         ON CONFLICT (hall_id, floor_no) DO UPDATE SET label = EXCLUDED.label
         RETURNING id`,
        [hallId, Number(floorNo), floorLabel || `Floor ${floorNo}`]
      );
      const floorId = floorRows[0].id;
      const seatLabels = ['A', 'B', 'C', 'D', 'E', 'F'];
      let roomsCreated = 0;
      let seatsCreated = 0;

      for (const roomNo of roomNumbers) {
        const { rows: rmRows } = await client.query(
          `INSERT INTO rooms (hall_id, floor_id, floor_no, room_no, room_type, capacity, monthly_rent, trimester_rent, status)
           VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, 'available')
           ON CONFLICT (hall_id, room_no) DO NOTHING
           RETURNING id`,
          [hallId, floorId, Number(floorNo), String(roomNo).trim(), roomType, Number(capacity), Number(trimesterRent) / 4, Number(trimesterRent)]
        );
        if (rmRows.length > 0) {
          roomsCreated += 1;
          for (let i = 0; i < Number(capacity); i += 1) {
            await client.query(
              `INSERT INTO seats (room_id, seat_no, status)
               VALUES ($1::uuid, $2, 'available')
               ON CONFLICT (room_id, seat_no) DO NOTHING`,
              [rmRows[0].id, seatLabels[i] || `S${i + 1}`]
            );
            seatsCreated += 1;
          }
        }
      }
      return { roomsCreated, seatsCreated };
    });

    return res.status(201).json(created);
  })
);

router.post(
  '/seats',
  requireAuth,
  requireRole(...HALL_ADMIN_ROLES),
  asyncHandler(async (req, res) => {
    const { roomId, seatNo } = req.body || {};
    if (!roomId || !seatNo?.trim()) {
      return res.status(400).json({ error: 'roomId and seatNo are required.' });
    }

    const { rows: roomRows } = await query(
      `SELECT r.capacity, COUNT(s.id)::int AS current_seats
       FROM rooms r
       LEFT JOIN seats s ON s.room_id = r.id
       WHERE r.id = $1::uuid
       GROUP BY r.id`,
      [roomId]
    );
    if (roomRows.length === 0) return res.status(404).json({ error: 'Room not found.' });

    if (!canAddSeatToRoom(roomRows[0].current_seats, roomRows[0].capacity)) {
      return res.status(400).json({
        error: `Cannot add seat: room capacity (${roomRows[0].capacity}) reached.`
      });
    }

    const { rows } = await query(
      `INSERT INTO seats (room_id, seat_no, status)
       VALUES ($1::uuid, $2, 'available')
       RETURNING *`,
      [roomId, seatNo.trim()]
    );
    return res.status(201).json({ seat: rows[0] });
  })
);

// ============================================================================
// FR-SEAT-07: Maintenance Blocking for Rooms & Seats
// ============================================================================
router.patch(
  '/rooms/:roomId/maintenance',
  requireAuth,
  requireRole(...HALL_ADMIN_ROLES),
  asyncHandler(async (req, res) => {
    const { roomId } = req.params;
    const { block = true, reason = 'Scheduled maintenance', maintenanceUntil = null } = req.body || {};

    await withTransaction(async (client) => {
      if (block) {
        const { rows: occupied } = await client.query(
          "SELECT COUNT(*)::int AS cnt FROM seats WHERE room_id = $1::uuid AND status = 'occupied'",
          [roomId]
        );
        if (occupied[0].cnt > 0) {
          const err = new Error('Cannot block room for maintenance while seats are occupied.');
          err.statusCode = 409;
          throw err;
        }
        await client.query(
          `UPDATE rooms
           SET status = 'maintenance', maintenance_reason = $1, maintenance_until = $2::timestamptz, updated_at = NOW()
           WHERE id = $3::uuid`,
          [reason, maintenanceUntil, roomId]
        );
        await client.query(
          `UPDATE seats
           SET status = 'maintenance', maintenance_reason = $1, maintenance_until = $2::timestamptz, updated_at = NOW()
           WHERE room_id = $3::uuid AND status = 'available'`,
          [reason, maintenanceUntil, roomId]
        );
      } else {
        await client.query(
          `UPDATE rooms
           SET status = 'available', maintenance_reason = NULL, maintenance_until = NULL, updated_at = NOW()
           WHERE id = $1::uuid`,
          [roomId]
        );
        await client.query(
          `UPDATE seats
           SET status = 'available', maintenance_reason = NULL, maintenance_until = NULL, updated_at = NOW()
           WHERE room_id = $1::uuid AND status = 'maintenance'`,
          [roomId]
        );
      }
    });

    await recordAuditLog({
      action: block ? 'ROOM_MAINTENANCE_BLOCKED' : 'ROOM_MAINTENANCE_UNBLOCKED',
      target: `Room ${roomId}`,
      user: req.user.name,
      role: req.user.role,
      actorId: req.user.id,
      entity: 'rooms',
      entityId: roomId,
      ipAddress: req.ip,
      justification: reason
    });

    return res.json({ success: true });
  })
);

router.patch(
  '/seats/:seatId/maintenance',
  requireAuth,
  requireRole(...HALL_ADMIN_ROLES),
  asyncHandler(async (req, res) => {
    const { seatId } = req.params;
    const { block = true, reason = 'Seat maintenance', maintenanceUntil = null } = req.body || {};

    const { rows } = await query('SELECT status FROM seats WHERE id = $1::uuid', [seatId]);
    if (rows.length === 0) return res.status(404).json({ error: 'Seat not found.' });
    if (block && rows[0].status === 'occupied') {
      return res.status(409).json({ error: 'Cannot block an occupied seat for maintenance.' });
    }

    await query(
      `UPDATE seats
       SET status = $1::seat_status,
           maintenance_reason = $2,
           maintenance_until = $3::timestamptz,
           updated_at = NOW()
       WHERE id = $4::uuid`,
      [block ? 'maintenance' : 'available', block ? reason : null, block ? maintenanceUntil : null, seatId]
    );

    return res.json({ success: true });
  })
);

router.patch(
  '/seats/:seatId/status',
  requireAuth,
  requireRole(...HALL_ADMIN_ROLES),
  asyncHandler(async (req, res) => {
    const { seatId } = req.params;
    const { status, reason = null } = req.body || {};
    const allowed = ['available', 'maintenance', 'reserved', 'occupied'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: 'Invalid seat status.' });
    }

    const { rows } = await query('SELECT status FROM seats WHERE id = $1::uuid', [seatId]);
    if (rows.length === 0) return res.status(404).json({ error: 'Seat not found.' });
    const prevStatus = rows[0].status;

    if (status === 'maintenance' && prevStatus === 'occupied') {
      return res.status(409).json({ error: 'Cannot block an occupied seat for maintenance. Make it available first.' });
    }

    await withTransaction(async (client) => {
      if (status === 'available') {
        await client.query(
          `UPDATE allocations
           SET status = 'vacated', check_out_date = COALESCE(check_out_date, CURRENT_DATE), updated_at = NOW()
           WHERE seat_id = $1::uuid AND status IN ('offered', 'accepted', 'allocated', 'checked_in')`,
          [seatId]
        );
      }

      await client.query(
        `UPDATE seats
         SET status = $1::seat_status,
             maintenance_reason = $2,
             maintenance_until = NULL,
             updated_at = NOW()
         WHERE id = $3::uuid`,
        [status, status === 'maintenance' ? (reason || 'Blocked by Hall Admin for maintenance') : null, seatId]
      );
    });

    await recordAuditLog({
      action: 'SEAT_STATUS_UPDATED',
      target: `Seat ${seatId}`,
      user: req.user.name,
      role: req.user.role,
      actorId: req.user.id,
      entity: 'seats',
      entityId: seatId,
      before: { status: prevStatus },
      after: { status },
      ipAddress: req.ip,
      justification: reason || `Seat status updated from ${prevStatus} to ${status}`
    });

    return res.json({ success: true, status });
  })
);

// ============================================================================
// FR-SEAT-06: Seat Transfer & Swap Requests with Peer Consent & Admin Approval
// ============================================================================
router.get(
  '/transfers',
  requireAuth,
  asyncHandler(async (req, res) => {
    const isAdmin = HALL_ADMIN_ROLES.includes(req.user.role);
    const whereClause = isAdmin ? '' : 'WHERE tr.student_id = $1::uuid OR tr.target_user_id = $1::uuid';
    const params = isAdmin ? [] : [req.user.id];

    const { rows } = await query(
      `SELECT tr.*, u.full_name AS student_name, u.university_id AS student_id_code,
              tu.full_name AS target_student_name, th.name AS target_hall_name,
              ts.seat_no AS target_seat_no, rm.room_no AS target_room_no
       FROM transfer_requests tr
       INNER JOIN users u ON u.id = tr.student_id
       LEFT JOIN users tu ON tu.id = tr.target_user_id
       LEFT JOIN halls th ON th.id = tr.target_hall_id
       LEFT JOIN seats ts ON ts.id = tr.target_seat_id
       LEFT JOIN rooms rm ON rm.id = ts.room_id
       ${whereClause}
       ORDER BY tr.created_at DESC`,
      params
    );

    return res.json({ transfers: rows });
  })
);

router.post(
  '/transfers',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { requestType = 'transfer', targetHallId = null, targetSeatId = null, targetStudentId = null, reason } =
      req.body || {};

    if (!reason?.trim()) return res.status(400).json({ error: 'Reason is required.' });

    const { rows: allocRows } = await query(
      `SELECT al.id, al.seat_id
       FROM allocations al
       INNER JOIN applications app ON app.id = al.application_id
       WHERE app.student_id = $1::uuid AND al.status IN ('allocated', 'checked_in')
       ORDER BY al.created_at DESC
       LIMIT 1`,
      [req.user.id]
    );
    if (allocRows.length === 0) {
      return res.status(400).json({ error: 'Only students with an active allocated/checked-in seat can request a transfer or swap.' });
    }

    let targetUserId = null;
    let resolvedSeatId = targetSeatId;
    let initialStatus = 'pending_approval';
    let peerConsentStatus = 'not_required';

    if (requestType === 'swap') {
      if (!targetStudentId) {
        return res.status(400).json({ error: 'targetStudentId is required for a seat swap request.' });
      }
      const { rows: targetRows } = await query(
        `SELECT u.id AS user_id, al.seat_id
         FROM users u
         INNER JOIN applications app ON app.student_id = u.id
         INNER JOIN allocations al ON al.application_id = app.id
         WHERE (u.university_id = $1 OR u.id::text = $1)
           AND al.status IN ('allocated', 'checked_in')
         LIMIT 1`,
        [String(targetStudentId)]
      );
      if (targetRows.length === 0) {
        return res.status(404).json({ error: 'Target student does not have an active occupied seat.' });
      }
      targetUserId = targetRows[0].user_id;
      resolvedSeatId = targetRows[0].seat_id;
      initialStatus = 'pending_peer_consent';
      peerConsentStatus = 'pending';
    }

    const { rows } = await query(
      `INSERT INTO transfer_requests (
         student_id, current_allocation_id, target_hall_id, target_seat_id,
         reason, status, request_type, target_user_id, peer_consent_status
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6::transfer_status, $7, $8::uuid, $9)
       RETURNING *`,
      [
        req.user.id,
        allocRows[0].id,
        targetHallId,
        resolvedSeatId,
        reason.trim(),
        initialStatus,
        requestType,
        targetUserId,
        peerConsentStatus
      ]
    );

    return res.status(201).json({ transfer: rows[0] });
  })
);

router.post(
  '/transfers/:id/peer-consent',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { accept = true } = req.body || {};
    const { rows } = await query(
      'SELECT * FROM transfer_requests WHERE id = $1::uuid AND target_user_id = $2::uuid LIMIT 1',
      [req.params.id, req.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Swap request not found for this student.' });
    }

    const nextStatus = accept ? 'pending_approval' : 'rejected';
    const nextConsent = accept ? 'accepted' : 'declined';

    const { rows: updated } = await query(
      `UPDATE transfer_requests
       SET status = $1::transfer_status,
           peer_consent_status = $2,
           peer_consented_at = NOW(),
           updated_at = NOW()
       WHERE id = $3::uuid
       RETURNING *`,
      [nextStatus, nextConsent, req.params.id]
    );

    return res.json({ transfer: updated[0] });
  })
);

router.post(
  '/transfers/:id/review',
  requireAuth,
  requireRole(...HALL_ADMIN_ROLES),
  asyncHandler(async (req, res) => {
    const { approved = true, remarks = '' } = req.body || {};
    const nextStatus = approved ? 'approved' : 'rejected';

    const updated = await withTransaction(async (client) => {
      const { rows } = await client.query(
        'SELECT * FROM transfer_requests WHERE id = $1::uuid FOR UPDATE',
        [req.params.id]
      );
      if (rows.length === 0) {
        const err = new Error('Transfer request not found.');
        err.statusCode = 404;
        throw err;
      }
      const tr = rows[0];
      if (tr.request_type === 'swap' && tr.peer_consent_status !== 'accepted' && approved) {
        const err = new Error('Cannot approve swap before peer consent is accepted.');
        err.statusCode = 409;
        throw err;
      }

      if (approved && tr.target_seat_id) {
        const { rows: curAlloc } = await client.query(
          'SELECT id, seat_id FROM allocations WHERE id = $1::uuid FOR UPDATE',
          [tr.current_allocation_id]
        );
        const oldSeatId = curAlloc[0]?.seat_id;

        if (tr.request_type === 'swap' && tr.target_user_id) {
          const { rows: targetAlloc } = await client.query(
            `SELECT al.id, al.seat_id FROM allocations al
             INNER JOIN applications app ON app.id = al.application_id
             WHERE app.student_id = $1::uuid AND al.status IN ('allocated', 'checked_in')
             LIMIT 1 FOR UPDATE`,
            [tr.target_user_id]
          );
          if (targetAlloc.length > 0 && oldSeatId) {
            await client.query('UPDATE allocations SET seat_id = $1::uuid WHERE id = $2::uuid', [
              targetAlloc[0].seat_id,
              tr.current_allocation_id
            ]);
            await client.query('UPDATE allocations SET seat_id = $1::uuid WHERE id = $2::uuid', [
              oldSeatId,
              targetAlloc[0].id
            ]);
          }
        } else if (oldSeatId) {
          const { rows: targetSeatCheck } = await client.query(
            `SELECT s.status
             FROM seats s
             WHERE s.id = $1::uuid
               AND NOT EXISTS (
                 SELECT 1 FROM allocations al
                 WHERE al.seat_id = s.id
                   AND al.status IN ('offered', 'accepted', 'allocated', 'checked_in')
               )
             FOR UPDATE`,
            [tr.target_seat_id]
          );
          if (targetSeatCheck.length === 0 || targetSeatCheck[0].status !== 'available') {
            const err = new Error('Target seat is no longer available and cannot be assigned to multiple students.');
            err.statusCode = 409;
            throw err;
          }
          await client.query(
            "UPDATE seats SET status = 'available', updated_at = NOW() WHERE id = $1::uuid",
            [oldSeatId]
          );
          await client.query(
            "UPDATE seats SET status = 'occupied', updated_at = NOW() WHERE id = $1::uuid",
            [tr.target_seat_id]
          );
          await client.query('UPDATE allocations SET seat_id = $1::uuid WHERE id = $2::uuid', [
            tr.target_seat_id,
            tr.current_allocation_id
          ]);
        }
      }

      const { rows: updRows } = await client.query(
        `UPDATE transfer_requests
         SET status = $1::transfer_status, reviewed_by = $2::uuid, remarks = $3, updated_at = NOW()
         WHERE id = $4::uuid
         RETURNING *`,
        [nextStatus, req.user.id, remarks || null, req.params.id]
      );
      return updRows[0];
    });

    await recordAuditLog({
      action: `TRANSFER_REQUEST_${nextStatus.toUpperCase()}`,
      target: req.params.id,
      user: req.user.name,
      role: req.user.role,
      actorId: req.user.id,
      entity: 'transfer_requests',
      entityId: req.params.id,
      ipAddress: req.ip,
      justification: remarks || nextStatus
    });

    return res.json({ transfer: updated });
  })
);

// ============================================================================
// FR-SEAT-09: End-of-Term Renewal & Vacate Requests
// ============================================================================
router.get(
  '/residency-requests',
  requireAuth,
  asyncHandler(async (req, res) => {
    const isAdmin = HALL_ADMIN_ROLES.includes(req.user.role);
    const { rows } = await query(
      `SELECT rr.*, u.full_name AS student_name, u.university_id AS student_id_code
       FROM residency_requests rr
       INNER JOIN users u ON u.id = rr.student_id
       ${isAdmin ? '' : 'WHERE rr.student_id = $1::uuid'}
       ORDER BY rr.created_at DESC`,
      isAdmin ? [] : [req.user.id]
    );
    return res.json({ residencyRequests: rows });
  })
);

router.post(
  '/residency-requests',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { requestType = 'renewal', plannedDate = null, reason = '' } = req.body || {};
    if (!['renewal', 'vacate'].includes(requestType)) {
      return res.status(400).json({ error: "requestType must be 'renewal' or 'vacate'." });
    }

    const { rows: allocRows } = await query(
      `SELECT al.id
       FROM allocations al
       INNER JOIN applications app ON app.id = al.application_id
       WHERE app.student_id = $1::uuid AND al.status IN ('allocated', 'checked_in')
       ORDER BY al.created_at DESC LIMIT 1`,
      [req.user.id]
    );
    if (allocRows.length === 0) {
      return res.status(400).json({ error: 'No active seat allocation found for this student.' });
    }

    const { rows } = await query(
      `INSERT INTO residency_requests (student_id, allocation_id, request_type, planned_date, reason, status)
       VALUES ($1::uuid, $2::uuid, $3, $4::date, $5, 'pending')
       RETURNING *`,
      [req.user.id, allocRows[0].id, requestType, plannedDate || null, reason || null]
    );
    return res.status(201).json({ residencyRequest: rows[0] });
  })
);

router.post(
  '/residency-requests/:id/review',
  requireAuth,
  requireRole(...HALL_ADMIN_ROLES),
  asyncHandler(async (req, res) => {
    const { approved = true, remarks = '' } = req.body || {};
    const status = approved ? 'approved' : 'rejected';
    const { rows } = await query(
      `UPDATE residency_requests
       SET status = $1, reviewed_by = $2::uuid, remarks = $3, updated_at = NOW()
       WHERE id = $4::uuid
       RETURNING *`,
      [status, req.user.id, remarks || null, req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Residency request not found.' });
    return res.json({ residencyRequest: rows[0] });
  })
);

export default router;
