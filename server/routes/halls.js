import { Router } from 'express';
import { query, parseJson } from '../db.js';
import { asyncHandler, optionalAuth, requireAuth, requireRole, recordAuditLog } from '../middleware/auth.js';

const HALL_EDITOR_ROLES = ['hall_admin', 'warden', 'provost', 'super_admin'];

const router = Router();

async function fetchHydratedHalls(hallIdFilter = null) {
  const hallQuery = hallIdFilter
    ? 'SELECT * FROM halls WHERE id = $1::uuid ORDER BY name ASC'
    : 'SELECT * FROM halls ORDER BY name ASC';
  const hallParams = hallIdFilter ? [hallIdFilter] : [];

  const [{ rows: hallRows }, { rows: roomRows }, { rows: seatRows }] = await Promise.all([
    query(hallQuery, hallParams),
    query('SELECT * FROM rooms ORDER BY floor_no ASC, room_no ASC'),
    query(
      `SELECT s.*, a.status AS allocation_status, app.application_no, u.full_name AS student_name, u.university_id AS student_id
       FROM seats s
       LEFT JOIN allocations a ON a.seat_id = s.id AND a.status IN ('offered', 'accepted', 'allocated', 'checked_in')
       LEFT JOIN applications app ON app.id = a.application_id
       LEFT JOIN users u ON u.id = app.student_id
       ORDER BY s.seat_no ASC`
    )
  ]);

  const seatsByRoom = new Map();
  for (const s of seatRows) {
    if (!seatsByRoom.has(s.room_id)) seatsByRoom.set(s.room_id, []);
    seatsByRoom.get(s.room_id).push({
      id: s.id,
      bedLabel: s.seat_no,
      seatNo: s.seat_no,
      status: s.status,
      student: s.student_name
        ? { name: s.student_name, studentId: s.student_id, applicationNo: s.application_no }
        : null
    });
  }

  const roomsByHall = new Map();
  for (const r of roomRows) {
    if (!roomsByHall.has(r.hall_id)) roomsByHall.set(r.hall_id, []);
    const beds = seatsByRoom.get(r.id) || [];
    roomsByHall.get(r.hall_id).push({
      id: r.id,
      floorNumber: r.floor_no,
      roomNumber: r.room_no,
      roomType: r.room_type,
      capacity: r.capacity,
      trimesterRent: Number(r.trimester_rent ?? (r.monthly_rent ? Number(r.monthly_rent) * 4 : 18000)),
      status: r.status,
      beds
    });
  }

  return hallRows.map((h) => {
    const rooms = roomsByHall.get(h.id) || [];
    const floorMap = new Map();
    let allocatedCount = 0;
    let availableCount = 0;

    for (const rm of rooms) {
      if (!floorMap.has(rm.floorNumber)) {
        floorMap.set(rm.floorNumber, { floorNumber: rm.floorNumber, rooms: [] });
      }
      floorMap.get(rm.floorNumber).rooms.push(rm);
      for (const b of rm.beds) {
        if (b.status === 'occupied' || b.status === 'reserved') allocatedCount += 1;
        if (b.status === 'available') availableCount += 1;
      }
    }

    const shortCode = h.name
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .toUpperCase()
      .slice(0, 6);

    const parsedAmenities = parseJson(h.amenities);
    const amenities = Array.isArray(parsedAmenities) && parsedAmenities.length > 0
      ? parsedAmenities
      : ['24/7 Security & CCTV', 'Broadband & Wi-Fi', 'Generator Backup', 'Housekeeping', 'Medical Support', 'Common & Study Room'];

    const computedRoomsCount = h.rooms_count ?? (rooms.length || Math.max(1, Math.round((h.capacity || 0) / 4)));
    const computedFloorsCount = h.floors_count ?? (floorMap.size || 5);

    return {
      id: h.id,
      code: h.code || shortCode,
      name: h.name,
      type: h.gender_type === 'female' ? 'Female' : 'Male',
      genderType: h.gender_type,
      campus: h.campus || 'Daffodil Smart City, Ashulia',
      description: h.description || `${h.name} provides modern 3–4 student shared residential accommodation at Daffodil Smart City.`,
      image: h.image_url || 'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?auto=format&fit=crop&w=900&q=80',
      warden: h.warden_name || 'Hall Provost & Warden Office',
      contact: h.contact_phone || '+880 1811-458800',
      floorsCount: computedFloorsCount,
      roomsCount: computedRoomsCount,
      amenities,
      trimesterFeeBdt: h.trimester_fee_bdt ?? (h.fixed_rent_bdt === 4500 ? 18000 : h.fixed_rent_bdt) ?? 18000,
      fixedRentBdt: (h.fixed_rent_bdt === 4500 ? 18000 : h.fixed_rent_bdt) ?? 18000,
      status: h.status,
      totalCapacity: h.capacity,
      allocatedCount,
      availableCount,
      floors: Array.from(floorMap.values()).sort((a, b) => a.floorNumber - b.floorNumber)
    };
  });
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { type, search } = req.query;
    let halls = await fetchHydratedHalls();

    if (type && type !== 'All') {
      halls = halls.filter((h) => h.type.toLowerCase() === String(type).toLowerCase());
    }
    if (search) {
      const q = String(search).toLowerCase();
      halls = halls.filter(
        (h) =>
          h.name.toLowerCase().includes(q) ||
          h.code.toLowerCase().includes(q) ||
          (h.campus && h.campus.toLowerCase().includes(q))
      );
    }

    res.json({ halls });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const halls = await fetchHydratedHalls(req.params.id);
    if (halls.length === 0) {
      return res.status(404).json({ error: 'Hall not found.' });
    }
    return res.json({ hall: halls[0] });
  })
);

function sanitizeHallImage(image) {
  if (image === undefined) return undefined;
  const trimmed = String(image || '').trim();
  if (!trimmed) return null;
  const isHttp = /^https?:\/\/.+/i.test(trimmed);
  const isLocalPath = trimmed.startsWith('/');
  const isDataUri = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
  if (!isHttp && !isLocalPath && !isDataUri) {
    const err = new Error('Hall picture must be a valid HTTP(S) URL, local path, or formatted JPG/PNG/WebP image.');
    err.statusCode = 400;
    throw err;
  }
  if (isDataUri && trimmed.length > 2_500_000) {
    const err = new Error('Formatted hall image exceeds maximum allowed size (2.5 MB).');
    err.statusCode = 400;
    throw err;
  }
  return trimmed;
}

router.post(
  '/',
  requireAuth,
  requireRole(...HALL_EDITOR_ROLES),
  asyncHandler(async (req, res) => {
    const {
      name,
      code = null,
      genderType = 'male',
      capacity = 200,
      status = 'active',
      campus = 'Daffodil Smart City, Ashulia',
      description = '',
      image = '',
      warden = '',
      contact = '',
      floorsCount = 5,
      roomsCount = 50,
      amenities = [],
      fixedRentBdt = 18000
    } = req.body || {};

    if (!name?.trim()) {
      return res.status(400).json({ error: 'Hall name is required.' });
    }

    const { rows } = await query(
      `INSERT INTO halls (
         name, code, gender_type, capacity, status, campus, description,
         image_url, warden_name, contact_phone, floors_count, rooms_count, amenities, fixed_rent_bdt
       )
       VALUES ($1, $2, $3::hall_gender_type, $4, $5::hall_status, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14)
       RETURNING id`,
      [
        name.trim(),
        code?.trim() || null,
        String(genderType).toLowerCase() === 'female' ? 'female' : 'male',
        Math.max(0, Number(capacity) || 0),
        ['active', 'inactive', 'maintenance'].includes(status) ? status : 'active',
        campus?.trim() || 'Daffodil Smart City, Ashulia',
        description?.trim() || null,
        image?.trim() || null,
        warden?.trim() || null,
        contact?.trim() || null,
        Math.max(1, Number(floorsCount) || 5),
        Math.max(1, Number(roomsCount) || 50),
        JSON.stringify(Array.isArray(amenities) ? amenities : []),
        Math.max(0, Number(fixedRentBdt) || 18000)
      ]
    );

    await recordAuditLog({
      action: 'HALL_CREATED',
      target: name.trim(),
      user: req.user?.name || 'Admin',
      role: req.user?.role || 'super_admin',
      actorId: req.user?.id || null,
      entity: 'halls',
      entityId: rows[0].id,
      ipAddress: req.ip,
      justification: 'Created residential hall via Advanced Settings'
    });

    const halls = await fetchHydratedHalls(rows[0].id);
    return res.status(201).json({ hall: halls[0] });
  })
);

router.patch(
  '/:id',
  requireAuth,
  requireRole(...HALL_EDITOR_ROLES),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const {
      name,
      code,
      genderType,
      capacity,
      status,
      campus,
      description,
      image,
      warden,
      contact,
      floorsCount,
      roomsCount,
      amenities,
      fixedRentBdt
    } = req.body || {};

    const safeImage = sanitizeHallImage(image);
    const { rows: existing } = await query('SELECT * FROM halls WHERE id = $1::uuid LIMIT 1', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Hall not found.' });
    }
    const prev = existing[0];
    const nextRent =
      fixedRentBdt !== undefined
        ? Math.max(0, Number(fixedRentBdt) || 0)
        : (prev.trimester_fee_bdt ?? prev.fixed_rent_bdt ?? 18000);

    await query(
      `UPDATE halls
       SET name = $1,
           code = $2,
           gender_type = $3::hall_gender_type,
           capacity = $4,
           status = $5::hall_status,
           campus = $6,
           description = $7,
           image_url = $8,
           warden_name = $9,
           contact_phone = $10,
           floors_count = $11,
           rooms_count = $12,
           amenities = $13::jsonb,
           fixed_rent_bdt = $14,
           trimester_fee_bdt = $15,
           updated_at = NOW()
       WHERE id = $16::uuid`,
      [
        name !== undefined ? String(name).trim() : prev.name,
        code !== undefined ? (String(code).trim() || null) : prev.code,
        genderType !== undefined ? (String(genderType).toLowerCase() === 'female' ? 'female' : 'male') : prev.gender_type,
        capacity !== undefined ? Math.max(0, Number(capacity) || 0) : prev.capacity,
        status !== undefined && ['active', 'inactive', 'maintenance'].includes(status) ? status : prev.status,
        campus !== undefined ? (String(campus).trim() || null) : prev.campus,
        description !== undefined ? (String(description).trim() || null) : prev.description,
        safeImage !== undefined ? safeImage : prev.image_url,
        warden !== undefined ? (String(warden).trim() || null) : prev.warden_name,
        contact !== undefined ? (String(contact).trim() || null) : prev.contact_phone,
        floorsCount !== undefined ? Math.max(1, Number(floorsCount) || 1) : prev.floors_count,
        roomsCount !== undefined ? Math.max(1, Number(roomsCount) || 1) : prev.rooms_count,
        amenities !== undefined ? JSON.stringify(Array.isArray(amenities) ? amenities : []) : JSON.stringify(parseJson(prev.amenities) || []),
        nextRent,
        nextRent,
        id
      ]
    );

    await recordAuditLog({
      action: 'HALL_PROFILE_UPDATED',
      target: name || prev.name,
      user: req.user?.name || 'Admin',
      role: req.user?.role || 'super_admin',
      actorId: req.user?.id || null,
      entity: 'halls',
      entityId: id,
      ipAddress: req.ip,
      justification: 'Updated hall profile, media, or facilities via Advanced Settings'
    });

    const halls = await fetchHydratedHalls(id);
    return res.json({ hall: halls[0] });
  })
);

router.patch(
  '/:hallId/seats',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { hallId } = req.params;
    const { floorNumber, roomNumber, seatId, newStatus, extraData = {} } = req.body || {};

    const validStatuses = ['available', 'reserved', 'occupied', 'maintenance'];
    const dbStatus = String(newStatus || '').toLowerCase();
    if (!validStatuses.includes(dbStatus)) {
      return res.status(400).json({ error: `Invalid seat status '${newStatus}'.` });
    }

    const { rows: seatRows } = await query(
      `SELECT s.id, s.status
       FROM seats s
       INNER JOIN rooms r ON r.id = s.room_id
       WHERE r.hall_id = $1::uuid
         AND (s.id::text = $2 OR (r.room_no = $3 AND s.seat_no = $2))
       LIMIT 1`,
      [hallId, String(seatId || ''), String(roomNumber || '')]
    );

    if (seatRows.length === 0) {
      return res.status(404).json({ error: 'Seat not found in specified hall/room.' });
    }

    const targetSeat = seatRows[0];
    await query('UPDATE seats SET status = $1::seat_status, updated_at = NOW() WHERE id = $2::uuid', [
      dbStatus,
      targetSeat.id
    ]);

    await recordAuditLog({
      action: 'SEAT_STATUS_UPDATED',
      target: `${hallId} Room ${roomNumber || '-'} Seat ${seatId}`,
      user: req.user?.name || 'Hall Admin',
      role: req.user?.role || 'warden',
      actorId: req.user?.id || null,
      entity: 'seats',
      entityId: targetSeat.id,
      beforeData: { status: targetSeat.status },
      afterData: { status: dbStatus, floorNumber, roomNumber },
      ipAddress: req.ip,
      justification: `Changed to ${dbStatus}. ${extraData.justification || ''}`
    });

    const halls = await fetchHydratedHalls(hallId);
    return res.json({ hall: halls[0] });
  })
);

export default router;
