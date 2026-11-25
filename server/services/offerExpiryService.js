import { withTransaction } from '../db.js';
import {
  transitionApplicationStatusInTx,
  allocateSeatTransactional
} from '../repositories/index.js';

export function isOfferExpired(offerExpiresAt, now = new Date()) {
  if (!offerExpiresAt) return false;
  return new Date(offerExpiresAt).getTime() <= now.getTime();
}

export async function promoteWaitlistForHall(hallId, roomType = null) {
  const { rows: waiting } = await withTransaction(async (client) => {
    const res = await client.query(
      `SELECT we.id, we.application_id, we.cycle_id, app.room_type
       FROM waitlist_entries we
       INNER JOIN applications app ON app.id = we.application_id
       INNER JOIN student_profiles sp ON sp.user_id = app.student_id
       INNER JOIN halls h ON h.id = $1::uuid
       WHERE we.status = 'waiting'
         AND (we.hall_id = $1::uuid OR h.gender_type::text = sp.gender::text)
       ORDER BY (CASE WHEN we.hall_id = $1::uuid THEN 0 ELSE 1 END) ASC, we.rank_position ASC
       LIMIT 1
       FOR UPDATE OF we SKIP LOCKED`,
      [hallId]
    );
    if (res.rows.length > 0) {
      await client.query(
        "UPDATE waitlist_entries SET status = 'promoted', updated_at = NOW() WHERE id = $1::uuid",
        [res.rows[0].id]
      );
    }
    return res;
  });

  if (waiting.length === 0) return null;
  const candidate = waiting[0];
  try {
    return await allocateSeatTransactional({
      applicationId: candidate.application_id,
      hallId,
      roomType: roomType || candidate.room_type || null
    });
  } catch {
    return null;
  }
}

/**
 * Automated offer expiration & waitlist promotion (FR-SEAT-04).
 */
export async function expireOffersAndPromoteWaitlist() {
  const releasedHalls = [];

  const expiredCount = await withTransaction(async (client) => {
    const { rows: expiredOffers } = await client.query(
      `SELECT al.id, al.application_id, al.seat_id, r.hall_id, r.room_type
       FROM allocations al
       INNER JOIN seats s ON s.id = al.seat_id
       INNER JOIN rooms r ON r.id = s.room_id
       WHERE al.status = 'offered'
         AND al.offer_expires_at <= NOW()
       FOR UPDATE OF al SKIP LOCKED`
    );

    for (const offer of expiredOffers) {
      await client.query(
        "UPDATE allocations SET status = 'expired', updated_at = NOW() WHERE id = $1::uuid",
        [offer.id]
      );
      await client.query(
        "UPDATE seats SET status = 'available', updated_at = NOW() WHERE id = $1::uuid",
        [offer.seat_id]
      );

      await transitionApplicationStatusInTx(client, {
        applicationId: offer.application_id,
        toStatus: 'offer_expired_declined',
        reason: 'Seat offer expired automatically after deadline'
      });

      releasedHalls.push({ hallId: offer.hall_id, roomType: offer.room_type });
    }

    return expiredOffers.length;
  });

  let promotedCount = 0;
  for (const item of releasedHalls) {
    const promoted = await promoteWaitlistForHall(item.hallId, item.roomType);
    if (promoted) promotedCount += 1;
  }

  return { expiredCount, promotedCount };
}
