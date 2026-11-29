import { neonPool, withTransaction } from '../db/neonClient.js';
import { transitionApplicationStatusInTx } from './applicationStateMachine.js';

export class NoAvailableSeatError extends Error {
  constructor(hallId, roomType) {
    super(
      `No available seat found in hall ${hallId}${roomType ? ` (room_type=${roomType})` : ''}`
    );
    this.name = 'NoAvailableSeatError';
    this.code = 'NO_AVAILABLE_SEAT';
  }
}

/**
 * Atomically reserves an available seat and creates an allocation offer.
 *
 * Concurrency guarantee:
 * - Acquires a row-level lock on an available seat via `SELECT ... FOR UPDATE OF s SKIP LOCKED`
 *   inside a single PostgreSQL transaction.
 * - Updates `seats.status = 'reserved'` before inserting into `allocations`.
 * - Enforced at the database level as well by partial unique indexes:
 *   `idx_allocations_one_active_per_seat` and `idx_allocations_one_active_per_application`.
 */
export async function allocateSeatTransactional(
  {
    applicationId,
    hallId,
    roomType = null,
    offerValidityHours = 48,
    actorId = null,
    ipAddress = null
  },
  poolOverride = neonPool
) {
  return withTransaction(async (client) => {
    // 0. Enforce single active allocation per application and per student
    const { rows: existingActive } = await client.query(
      `SELECT al.id, al.seat_id
       FROM allocations al
       INNER JOIN applications a ON a.id = al.application_id
       WHERE (
         al.application_id = $1::uuid
         OR a.student_id = (SELECT student_id FROM applications WHERE id = $1::uuid)
       )
         AND al.status IN ('offered', 'accepted', 'allocated', 'checked_in')
       LIMIT 1`,
      [applicationId]
    );
    if (existingActive.length > 0) {
      const err = new Error('Student or application already has an active seat allocation.');
      err.statusCode = 409;
      err.code = 'ALREADY_ALLOCATED';
      throw err;
    }

    // 1. Lock the next available seat in the target hall without blocking other concurrent workers
    const seatParams = roomType ? [hallId, roomType] : [hallId];
    const roomTypeClause = roomType ? 'AND r.room_type = $2' : '';

    const { rows: seatRows } = await client.query(
      `SELECT s.id, s.room_id, s.seat_no, s.status, r.hall_id, r.floor_no, r.room_no, r.room_type
       FROM seats s
       INNER JOIN rooms r ON r.id = s.room_id
       INNER JOIN halls h ON h.id = r.hall_id
       WHERE s.status = 'available'
         AND r.status = 'available'
         AND h.status = 'active'
         AND r.hall_id = $1
         ${roomTypeClause}
         AND NOT EXISTS (
           SELECT 1 FROM allocations al
           WHERE al.seat_id = s.id
             AND al.status IN ('offered', 'accepted', 'allocated', 'checked_in')
         )
       ORDER BY r.floor_no ASC, r.room_no ASC, s.seat_no ASC
       LIMIT 1
       FOR UPDATE OF s SKIP LOCKED`,
      seatParams
    );

    if (seatRows.length === 0) {
      throw new NoAvailableSeatError(hallId, roomType);
    }

    const lockedSeat = seatRows[0];

    // 2. Mark seat as reserved (guarded by status = 'available' so a seat can never be double-assigned)
    const { rows: updatedSeatRows } = await client.query(
      `UPDATE seats
       SET status = 'reserved', updated_at = NOW()
       WHERE id = $1 AND status = 'available'
       RETURNING *`,
      [lockedSeat.id]
    );
    if (updatedSeatRows.length === 0) {
      throw new NoAvailableSeatError(hallId, roomType);
    }
    const reservedSeat = updatedSeatRows[0];

    // 3. Create the allocation offer record
    const validityHours = Math.max(1, Number(offerValidityHours) || 48);
    const { rows: allocationRows } = await client.query(
      `INSERT INTO allocations (
         application_id,
         seat_id,
         offered_at,
         offer_expires_at,
         status
       )
       VALUES ($1, $2, NOW(), NOW() + ($3 || ' hours')::interval, 'offered')
       RETURNING *`,
      [applicationId, lockedSeat.id, String(validityHours)]
    );
    const allocation = allocationRows[0];

    // 4. Transition application status via strict state machine (stepping through intermediate states if needed)
    const { rows: appStatusRows } = await client.query(
      'SELECT status, student_id, application_no FROM applications WHERE id = $1::uuid',
      [applicationId]
    );
    const currentStatus = appStatusRows[0]?.status;
    if (currentStatus === 'submitted' || currentStatus === 'correction_required') {
      await transitionApplicationStatusInTx(client, {
        applicationId,
        toStatus: 'under_verification',
        actorId,
        ipAddress,
        reason: 'Direct seat approval initiated by Hall Admin'
      });
      await transitionApplicationStatusInTx(client, {
        applicationId,
        toStatus: 'verified',
        actorId,
        ipAddress,
        reason: 'Approved directly by Hall Admin'
      });
      await transitionApplicationStatusInTx(client, {
        applicationId,
        toStatus: 'scored_ranked',
        actorId,
        ipAddress,
        reason: 'Ranked for seat allocation'
      });
      await transitionApplicationStatusInTx(client, {
        applicationId,
        toStatus: 'shortlisted',
        actorId,
        ipAddress,
        reason: 'Shortlisted for seat offer'
      });
    } else if (currentStatus === 'under_verification') {
      await transitionApplicationStatusInTx(client, {
        applicationId,
        toStatus: 'verified',
        actorId,
        ipAddress,
        reason: 'Approved directly by Hall Admin'
      });
      await transitionApplicationStatusInTx(client, {
        applicationId,
        toStatus: 'scored_ranked',
        actorId,
        ipAddress,
        reason: 'Ranked for seat allocation'
      });
      await transitionApplicationStatusInTx(client, {
        applicationId,
        toStatus: 'shortlisted',
        actorId,
        ipAddress,
        reason: 'Shortlisted for seat offer'
      });
    } else if (currentStatus === 'verified') {
      await transitionApplicationStatusInTx(client, {
        applicationId,
        toStatus: 'scored_ranked',
        actorId,
        ipAddress,
        reason: 'Ranked for seat allocation'
      });
      await transitionApplicationStatusInTx(client, {
        applicationId,
        toStatus: 'shortlisted',
        actorId,
        ipAddress,
        reason: 'Shortlisted for seat offer'
      });
    } else if (currentStatus === 'scored_ranked') {
      await transitionApplicationStatusInTx(client, {
        applicationId,
        toStatus: 'shortlisted',
        actorId,
        ipAddress,
        reason: 'Shortlisted for seat offer'
      });
    }

    const { application } = await transitionApplicationStatusInTx(client, {
      applicationId,
      toStatus: 'seat_offered',
      actorId,
      ipAddress,
      reason: `Seat ${lockedSeat.room_no}-${lockedSeat.seat_no} offered`
    });

    await client.query(
      `INSERT INTO notifications (user_id, channel, title, body, sent_at)
       VALUES ($1::uuid, 'in_app', $2, $3, NOW())`,
      [
        application.student_id,
        `Provisional Seat Offered (${application.application_no})`,
        `You have been offered Room ${lockedSeat.room_no}, Seat ${lockedSeat.seat_no}. Please accept and complete confirmation payment within ${validityHours} hours.`
      ]
    );

    // 5. Write allocation creation snapshot to append-only audit_logs
    await client.query(
      `INSERT INTO audit_logs (actor_id, action, entity, entity_id, before_data, after_data, ip_address)
       VALUES ($1, 'allocation.seat_offered', 'allocations', $2, $3::jsonb, $4::jsonb, $5::inet)`,
      [
        actorId,
        String(allocation.id),
        JSON.stringify({ seat_id: lockedSeat.id, seat_status: 'available' }),
        JSON.stringify({
          allocation_id: allocation.id,
          application_id: applicationId,
          seat_id: lockedSeat.id,
          seat_status: reservedSeat.status,
          offer_expires_at: allocation.offer_expires_at
        }),
        ipAddress
      ]
    );

    return { allocation, seat: reservedSeat, application };
  }, poolOverride);
}
