import { query, parseJson } from '../db.js';
import { allocateSeatTransactional, NoAvailableSeatError } from '../repositories/seatAllocationRepo.js';

export async function isAutoBookOnApprovalEnabled() {
  const { rows } = await query("SELECT value FROM settings WHERE key = 'autoBookOnApproval' LIMIT 1");
  if (rows.length === 0) return false;
  return parseJson(rows[0].value) === true;
}

/**
 * Attempts to automatically book one available seat for an approved/verified application.
 * Relies on `allocateSeatTransactional` to strictly guarantee that no single seat can
 * ever be assigned to more than one student.
 */
export async function tryAutoBookSeatForApplication({
  applicationId,
  actorId = null,
  ipAddress = null,
  offerValidityHours = 48
}) {
  const { rows: appRows } = await query(
    `SELECT app.id, app.status, app.preferred_hall_id, app.hall_preferences, app.room_type, sp.gender
     FROM applications app
     LEFT JOIN student_profiles sp ON sp.user_id = app.student_id
     WHERE app.id = $1::uuid
     LIMIT 1`,
    [applicationId]
  );

  if (appRows.length === 0) {
    return { booked: false, reason: 'Application not found.' };
  }

  const app = appRows[0];
  if (!['verified', 'scored_ranked', 'shortlisted', 'waitlisted'].includes(app.status)) {
    return { booked: false, reason: `Application status '${app.status}' is not eligible for seat booking.` };
  }

  const parsedPrefs = parseJson(app.hall_preferences);
  const candidateHallIds = [];
  if (Array.isArray(parsedPrefs)) {
    for (const p of parsedPrefs) {
      if (p?.hallId && !candidateHallIds.includes(p.hallId)) {
        candidateHallIds.push(p.hallId);
      }
    }
  }
  if (app.preferred_hall_id && !candidateHallIds.includes(app.preferred_hall_id)) {
    candidateHallIds.unshift(app.preferred_hall_id);
  }

  // Fallback to active halls matching the student's gender if preferred halls have no vacancy
  const normalizedGender = String(app.gender || '').toLowerCase();
  const genderFilter = normalizedGender === 'female' ? 'female' : normalizedGender === 'male' ? 'male' : null;
  const { rows: hallRows } = await query(
    `SELECT id FROM halls
     WHERE status = 'active'
       ${genderFilter ? 'AND gender_type = $1::hall_gender_type' : ''}
     ORDER BY name ASC`,
    genderFilter ? [genderFilter] : []
  );
  for (const h of hallRows) {
    if (!candidateHallIds.includes(h.id)) {
      candidateHallIds.push(h.id);
    }
  }

  for (const hallId of candidateHallIds) {
    // 1. Try preferred room type first
    if (app.room_type) {
      try {
        const result = await allocateSeatTransactional({
          applicationId,
          hallId,
          roomType: app.room_type,
          offerValidityHours,
          actorId,
          ipAddress
        });
        return { booked: true, ...result };
      } catch (err) {
        if (err?.code === 'ALREADY_ALLOCATED' || err?.statusCode === 409) {
          return { booked: false, reason: err.message };
        }
        if (!(err instanceof NoAvailableSeatError) && err?.code !== 'NO_AVAILABLE_SEAT') {
          throw err;
        }
      }
    }

    // 2. Fallback to any available room type in the candidate hall
    try {
      const result = await allocateSeatTransactional({
        applicationId,
        hallId,
        roomType: null,
        offerValidityHours,
        actorId,
        ipAddress
      });
      return { booked: true, ...result };
    } catch (err) {
      if (err?.code === 'ALREADY_ALLOCATED' || err?.statusCode === 409) {
        return { booked: false, reason: err.message };
      }
      if (!(err instanceof NoAvailableSeatError) && err?.code !== 'NO_AVAILABLE_SEAT') {
        throw err;
      }
    }
  }

  return { booked: false, reason: 'No available seats found in eligible halls.' };
}

/**
 * Batch-books seats for all currently approved/verified applications that do not
 * yet have an active seat allocation, ordered by merit rank and submission time.
 */
export async function autoBookApprovedApplications({ actorId = null, ipAddress = null } = {}) {
  const { rows } = await query(
    `SELECT app.id, app.application_no
     FROM applications app
     WHERE app.status IN ('verified', 'scored_ranked', 'shortlisted')
       AND NOT EXISTS (
         SELECT 1 FROM allocations al
         WHERE al.application_id = app.id
           AND al.status IN ('offered', 'accepted', 'allocated', 'checked_in')
       )
     ORDER BY app.rank ASC NULLS LAST, app.total_score DESC NULLS LAST, app.submitted_at ASC NULLS LAST`
  );

  let bookedCount = 0;
  let skippedCount = 0;
  const bookedItems = [];

  for (const row of rows) {
    const res = await tryAutoBookSeatForApplication({
      applicationId: row.id,
      actorId,
      ipAddress
    });
    if (res.booked) {
      bookedCount += 1;
      bookedItems.push({
        applicationId: row.id,
        applicationNo: row.application_no,
        seatNo: res.seat?.seat_no
      });
    } else {
      skippedCount += 1;
    }
  }

  return {
    totalEligible: rows.length,
    bookedCount,
    skippedCount,
    bookedItems
  };
}
