import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query, parseJson, withTransaction } from '../db.js';
import {
  asyncHandler,
  optionalAuth,
  recordAuditLog,
  normalizeRoleForDb
} from '../middleware/auth.js';
import {
  USER_SELECT_SQL,
  mapUserRowToFrontend,
  findUserById
} from '../repositories/userRepo.js';

const router = Router();

const DEFAULT_SETTINGS = {
  trimesterRentBdt: 18000,
  registrationFeeBdt: 5000,
  roomChangeFeeBdt: 3000,
  lateCancellationFineBdt: 1000,
  lateRenewalFineBdt: 500,
  paymentDeadlineWorkingDays: 3,
  offerValidityDays: 3,
  minCgpaEligibility: 2.5,
  maxUploadSizeMb: 5,
  allowedFileTypes: ['PDF', 'JPG', 'PNG'],
  autoBookOnApproval: false,
  platformName: 'DIU Nest',
  platformTagline: 'Smart Hall Platform',
  activeCycleLabel: 'Fall 2026 Seat Allocation',
  supportEmail: 'halloffice@diu.edu.bd',
  supportPhone: '+880 1811-458800',
  maintenanceBanner: ''
};

// FR-AUTH-06: User & Role Management
router.get(
  '/users',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { rows } = await query(`${USER_SELECT_SQL} ORDER BY u.created_at DESC`);
    res.json({ users: rows.map(mapUserRowToFrontend) });
  })
);

router.post(
  '/users',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const {
      name,
      email,
      role = 'hall_admin',
      phone,
      password = 'diu@2026'
    } = req.body || {};

    if (!name?.trim() || !email?.trim()) {
      return res.status(400).json({ error: 'Name and email are required.' });
    }

    const { rows: existing } = await query(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1)',
      [email.trim()]
    );
    if (existing.length > 0) {
      return res.status(409).json({ error: 'A user with this email already exists.' });
    }

    const dbRole = normalizeRoleForDb(role);
    const officerId = `DIU-${dbRole.toUpperCase().slice(0, 4)}-${Math.floor(100 + Math.random() * 900)}`;
    const userPhone = phone?.trim() || `+88017${Math.floor(10000000 + Math.random() * 89999999)}`;
    const passwordHash = bcrypt.hashSync(password, 10);

    const userId = await withTransaction(async (client) => {
      const { rows: uRows } = await client.query(
        `INSERT INTO users (university_id, full_name, email, email_verified, phone, password_hash, status)
         VALUES ($1, $2, $3, TRUE, $4, $5, 'active')
         RETURNING id`,
        [officerId, name.trim(), email.trim().toLowerCase(), userPhone, passwordHash]
      );
      const id = uRows[0].id;
      await client.query(
        `INSERT INTO user_roles (user_id, role_id)
         SELECT $1, id FROM roles WHERE name = $2::role_name`,
        [id, dbRole]
      );
      return id;
    });

    const userRow = await findUserById(userId);
    const profile = mapUserRowToFrontend(userRow);

    await recordAuditLog({
      action: 'STAFF_ACCOUNT_CREATED',
      target: `${profile.email} (${dbRole})`,
      user: req.user?.name || 'Super Admin',
      role: 'super_admin',
      actorId: req.user?.id || null,
      entity: 'users',
      entityId: profile.id,
      ipAddress: req.ip,
      justification: 'Created staff/authority account (FR-AUTH-06)'
    });

    res.status(201).json({ user: profile });
  })
);

router.patch(
  '/users/:id',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const existing = await findUserById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'User not found.' });

    const { role, status } = req.body || {};

    await withTransaction(async (client) => {
      if (status && ['active', 'suspended', 'deactivated'].includes(status)) {
        await client.query(
          'UPDATE users SET status = $1::user_status WHERE id = $2::uuid',
          [status, req.params.id]
        );
      }
      if (role) {
        const dbRole = normalizeRoleForDb(role);
        await client.query('DELETE FROM user_roles WHERE user_id = $1::uuid', [req.params.id]);
        await client.query(
          `INSERT INTO user_roles (user_id, role_id)
           SELECT $1::uuid, id FROM roles WHERE name = $2::role_name`,
          [req.params.id, dbRole]
        );
      }
    });

    const updatedRow = await findUserById(req.params.id);
    const updated = mapUserRowToFrontend(updatedRow);

    await recordAuditLog({
      action: 'USER_ROLE_OR_STATUS_UPDATED',
      target: updated.email,
      user: req.user?.name || 'Super Admin',
      role: 'super_admin',
      actorId: req.user?.id || null,
      entity: 'users',
      entityId: updated.id,
      ipAddress: req.ip,
      justification: `Role: ${updated.role}, Status: ${updated.status}`
    });

    res.json({ user: updated });
  })
);

// FR-ADM-04: Bulk CSV Student Academic Data Import
router.post(
  '/import-students',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { csvText } = req.body || {};
    if (!csvText?.trim()) {
      return res.status(400).json({ error: 'CSV content is required.' });
    }

    const lines = csvText
      .trim()
      .split(/\r?\n/)
      .filter((l) => l.trim());
    if (lines.length < 2) {
      return res.status(400).json({ error: 'CSV must include header row and at least one student row.' });
    }

    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    let imported = 0;
    const errors = [];
    const defaultHash = bcrypt.hashSync('diu@2026', 10);

    for (let i = 1; i < lines.length; i += 1) {
      const cols = lines[i].split(',').map((c) => c.trim());
      const row = Object.fromEntries(headers.map((h, idx) => [h, cols[idx] || '']));
      const studentId = row.studentid || row.student_id || row.university_id;
      const name = row.name || row.full_name;
      const email = row.email || `${studentId}@diu.edu.bd`;

      if (!studentId || !name) {
        errors.push(`Row ${i + 1}: Missing studentId or name.`);
        continue;
      }

      const cgpa = Math.min(4, Math.max(0, Number(row.cgpa || 3.5)));
      const phone = row.phone || `+88017${String(10000000 + i)}`;

      try {
        await withTransaction(async (client) => {
          const { rows: uRows } = await client.query(
            `INSERT INTO users (university_id, full_name, email, email_verified, phone, password_hash, status)
             VALUES ($1, $2, $3, TRUE, $4, $5, 'active')
             ON CONFLICT (university_id) DO UPDATE SET full_name = EXCLUDED.full_name
             RETURNING id`,
            [studentId, name, email.toLowerCase(), phone, defaultHash]
          );
          const userId = uRows[0].id;

          await client.query(
            `INSERT INTO user_roles (user_id, role_id)
             SELECT $1, id FROM roles WHERE name = 'student'
             ON CONFLICT DO NOTHING`,
            [userId]
          );

          await client.query(
            `INSERT INTO student_profiles (
               user_id, department, program, batch, semester, cgpa, gender,
               home_district, home_upazila, address, guardian_name, guardian_phone
             ) VALUES ($1, $2, 'B.Sc.', $3, 1, $4, 'male', 'Dhaka', 'Savar', 'Dhaka', 'Guardian', $5)
             ON CONFLICT (user_id) DO UPDATE SET cgpa = EXCLUDED.cgpa, department = EXCLUDED.department`,
            [userId, row.department || 'CSE', row.batch || '61', cgpa, phone]
          );
        });
        imported += 1;
      } catch (err) {
        errors.push(`Row ${i + 1}: ${err.message}`);
      }
    }

    await recordAuditLog({
      action: 'BULK_STUDENT_CSV_IMPORT',
      target: `${imported} students imported`,
      user: req.user?.name || 'Super Admin',
      role: 'super_admin',
      actorId: req.user?.id || null,
      entity: 'users',
      entityId: 'bulk-import',
      ipAddress: req.ip,
      justification: `Imported ${imported} academic profiles via CSV`
    });

    res.json({ imported, errors });
  })
);

// FR-ADM-06: System Settings
router.get(
  '/settings',
  asyncHandler(async (req, res) => {
    const { rows } = await query('SELECT key, value FROM settings');
    if (rows.length === 0) {
      return res.json({ settings: DEFAULT_SETTINGS });
    }
    const dbMap = Object.fromEntries(rows.map((r) => [r.key, parseJson(r.value)]));
    res.json({ settings: { ...DEFAULT_SETTINGS, ...dbMap } });
  })
);

router.put(
  '/settings',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const incoming = req.body || {};
    const merged = { ...DEFAULT_SETTINGS, ...incoming };

    for (const [key, value] of Object.entries(incoming)) {
      await query(
        `INSERT INTO settings (key, value, updated_by, updated_at)
         VALUES ($1, $2::jsonb, $3::uuid, NOW())
         ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
        [key, JSON.stringify(value), req.user?.id || null]
      );
    }

    await recordAuditLog({
      action: 'SYSTEM_SETTINGS_UPDATED',
      target: 'Global System Configuration',
      user: req.user?.name || 'Super Admin',
      role: 'super_admin',
      actorId: req.user?.id || null,
      entity: 'settings',
      entityId: 'global',
      ipAddress: req.ip,
      justification: 'Updated system fee/cycle/upload rules (FR-ADM-06)'
    });

    res.json({ settings: merged });
  })
);

// FR-ADM-02: CSV Report Exports
router.get(
  '/export/:type',
  asyncHandler(async (req, res) => {
    const { type } = req.params;
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

    let csv = '';
    if (type === 'merit-list' || type === 'allocations') {
      const { rows } = await query(
        `SELECT app.application_no, u.university_id, u.full_name, sp.department, sp.cgpa,
                app.status, app.total_score, app.rank, h.name AS hall_name, rm.room_no
         FROM applications app
         INNER JOIN users u ON u.id = app.student_id
         LEFT JOIN student_profiles sp ON sp.user_id = u.id
         LEFT JOIN allocations al ON al.application_id = app.id AND al.status IN ('offered','accepted','allocated','checked_in')
         LEFT JOIN seats s ON s.id = al.seat_id
         LEFT JOIN rooms rm ON rm.id = s.room_id
         LEFT JOIN halls h ON h.id = COALESCE(rm.hall_id, app.preferred_hall_id)
         ORDER BY app.rank ASC NULLS LAST, app.submitted_at DESC`
      );
      csv = [
        ['AppNumber', 'StudentID', 'Name', 'Department', 'CGPA', 'Status', 'TotalScore', 'Rank', 'Hall', 'Room'].join(','),
        ...rows.map((a) =>
          [
            esc(a.application_no),
            esc(a.university_id),
            esc(a.full_name),
            esc(a.department),
            esc(a.cgpa),
            esc(a.status),
            esc(a.total_score ?? ''),
            esc(a.rank ?? ''),
            esc(a.hall_name ?? ''),
            esc(a.room_no ?? '')
          ].join(',')
        )
      ].join('\n');
    } else if (type === 'payments') {
      const { rows } = await query(
        `SELECT p.id, p.gateway_txn_id, u.university_id, u.full_name, p.gateway, p.amount, p.trimester_name, p.payment_period_start, p.payment_period_end, p.seat_valid_until, p.status, p.created_at
         FROM payments p
         INNER JOIN users u ON u.id = p.user_id
         ORDER BY p.created_at DESC`
      );
      csv = [
        ['ID', 'TransactionID', 'StudentID', 'StudentName', 'Trimester', 'PeriodStart', 'PeriodEnd', 'SeatValidUntil', 'Method', 'AmountBDT', 'Status', 'Date'].join(','),
        ...rows.map((p) =>
          [
            esc(p.id),
            esc(p.gateway_txn_id),
            esc(p.university_id),
            esc(p.full_name),
            esc(p.trimester_name ?? ''),
            esc(p.payment_period_start ?? ''),
            esc(p.payment_period_end ?? ''),
            esc(p.seat_valid_until ?? ''),
            esc(p.gateway),
            esc(p.amount),
            esc(p.status),
            esc(p.created_at)
          ].join(',')
        )
      ].join('\n');
    } else if (type === 'vacancy') {
      const { rows } = await query(
        `SELECT h.name, h.gender_type, h.capacity,
                COUNT(s.id) FILTER (WHERE s.status IN ('occupied','reserved'))::int AS allocated,
                COUNT(s.id) FILTER (WHERE s.status = 'available')::int AS available
         FROM halls h
         LEFT JOIN rooms r ON r.hall_id = h.id
         LEFT JOIN seats s ON s.room_id = r.id
         GROUP BY h.id
         ORDER BY h.name ASC`
      );
      csv = [
        ['HallName', 'Type', 'TotalCapacity', 'Allocated', 'Available'].join(','),
        ...rows.map((h) =>
          [esc(h.name), esc(h.gender_type), esc(h.capacity), esc(h.allocated), esc(h.available)].join(',')
        )
      ].join('\n');
    } else {
      return res.status(400).json({ error: 'Unknown export type.' });
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="diu-nest-${type}.csv"`);
    return res.send(csv);
  })
);

export default router;
