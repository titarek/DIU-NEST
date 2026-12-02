import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query, withTransaction } from '../db.js';
import {
  asyncHandler,
  signToken,
  requireAuth,
  recordAuditLog,
  normalizeRoleForDb
} from '../middleware/auth.js';
import {
  mapUserRowToFrontend,
  findUserByIdentifier,
  findUserById,
  findUserByRole
} from '../repositories/userRepo.js';

const router = Router();
const resetOtps = new Map();
const failedLoginTracker = new Map();

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const {
      fullName,
      studentId,
      email,
      department = 'CSE',
      program = 'B.Sc. in Computer Science & Engineering',
      batch = '61',
      semester = 1,
      cgpa = 3.5,
      gender = 'male',
      homeDistrict = '',
      homeUpazila = '',
      address = '',
      guardianName = '',
      guardianPhone = '',
      phone,
      password
    } = req.body || {};

    if (!fullName?.trim()) {
      return res.status(400).json({ error: 'Full name is required.' });
    }
    if (!/^\d{3}-\d{2}-\d{3,4}$/.test(studentId || '')) {
      return res.status(400).json({ error: 'Student ID must follow DIU format (e.g. 221-15-5842 or 221-15-584).' });
    }
    if (!email || !email.toLowerCase().endsWith('diu.edu.bd')) {
      return res.status(400).json({ error: 'Must be an official DIU domain email (@diu.edu.bd).' });
    }
    if (!phone?.trim()) {
      return res.status(400).json({ error: 'Mobile number is required.' });
    }
    if (!password || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const { rows: existing } = await query(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1) OR university_id = $2 OR phone = $3',
      [email.trim(), studentId.trim(), phone.trim()]
    );

    if (existing.length > 0) {
      return res
        .status(409)
        .json({ error: 'An account with this DIU email, Student ID, or phone already exists.' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const normalizedGender = ['male', 'female', 'other'].includes(String(gender).toLowerCase())
      ? String(gender).toLowerCase()
      : 'male';
    const numericSemester = Math.min(16, Math.max(1, parseInt(semester, 10) || 1));
    const numericCgpa = Math.min(4, Math.max(0, Number(cgpa) || 3.5));

    const userId = await withTransaction(async (client) => {
      const { rows: userRows } = await client.query(
        `INSERT INTO users (university_id, full_name, email, email_verified, phone, password_hash, status)
         VALUES ($1, $2, $3, FALSE, $4, $5, 'active')
         RETURNING id`,
        [studentId.trim(), fullName.trim(), email.trim().toLowerCase(), phone.trim(), passwordHash]
      );
      const newUserId = userRows[0].id;

      await client.query(
        `INSERT INTO user_roles (user_id, role_id)
         SELECT $1, id FROM roles WHERE name = 'student'`,
        [newUserId]
      );

      await client.query(
        `INSERT INTO student_profiles (
           user_id, department, program, batch, semester, cgpa, gender,
           home_district, home_upazila, address, guardian_name, guardian_phone
         ) VALUES ($1, $2, $3, $4, $5, $6, $7::gender_type, $8, $9, $10, $11, $12)`,
        [
          newUserId,
          department,
          program,
          String(batch),
          numericSemester,
          numericCgpa,
          normalizedGender,
          homeDistrict,
          homeUpazila,
          address,
          guardianName,
          guardianPhone?.trim() || ''
        ]
      );

      return newUserId;
    });

    const userRow = await findUserById(userId);
    const profile = mapUserRowToFrontend(userRow);

    await recordAuditLog({
      action: 'STUDENT_REGISTERED',
      target: `${profile.studentId} (${profile.name})`,
      user: profile.name,
      role: 'student',
      actorId: profile.id,
      entity: 'users',
      entityId: profile.id,
      ipAddress: req.ip,
      justification: 'New student account registered via public portal'
    });

    const token = signToken(profile);
    return res.status(201).json({ token, user: profile });
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { identifier, password, role } = req.body || {};

    if (role && !identifier) {
      const dbRole = normalizeRoleForDb(role);
      const userRow = await findUserByRole(dbRole);
      if (!userRow) {
        return res.status(404).json({ error: 'Role account not found.' });
      }
      const user = mapUserRowToFrontend(userRow);
      const token = signToken(user);
      return res.json({ token, user });
    }

    if (!identifier?.trim() || !password) {
      return res.status(400).json({ error: 'Identifier and password are required.' });
    }

    const row = await findUserByIdentifier(identifier);
    if (!row) {
      return res.status(401).json({ error: 'Invalid DIU credentials.' });
    }

    const profile = mapUserRowToFrontend(row);

    if (profile.status === 'suspended' || profile.status === 'deactivated') {
      return res
        .status(403)
        .json({ error: `Account is ${profile.status}. Contact DIU Nest Super Admin.` });
    }

    const lockState = failedLoginTracker.get(row.id);
    if (lockState?.lockedUntil && lockState.lockedUntil > Date.now()) {
      return res.status(423).json({
        error: 'Account temporarily locked due to repeated failed login attempts. Try again in 15 minutes.'
      });
    }

    const isValid = bcrypt.compareSync(password, row.password_hash);
    if (!isValid) {
      const attempts = (lockState?.attempts || 0) + 1;
      const lockedUntil = attempts >= 5 ? Date.now() + 15 * 60 * 1000 : null;
      failedLoginTracker.set(row.id, { attempts, lockedUntil });

      if (lockedUntil) {
        await recordAuditLog({
          action: 'ACCOUNT_LOCKED',
          target: profile.email,
          user: 'Security Monitor',
          role: 'System',
          entity: 'users',
          entityId: row.id,
          ipAddress: req.ip,
          justification: '5 consecutive failed login attempts (FR-AUTH-05)'
        });
        return res.status(423).json({
          error: 'Account locked for 15 minutes after 5 failed login attempts.'
        });
      }

      return res.status(401).json({ error: 'Invalid DIU credentials.' });
    }

    failedLoginTracker.delete(row.id);
    await query('UPDATE users SET last_login_at = NOW() WHERE id = $1::uuid', [row.id]);

    const token = signToken(profile);

    await recordAuditLog({
      action: 'USER_LOGIN',
      target: profile.email,
      user: profile.name,
      role: profile.role,
      actorId: profile.id,
      entity: 'users',
      entityId: profile.id,
      ipAddress: req.ip,
      justification: 'Authenticated via DIU Nest API'
    });

    return res.json({ token, user: profile });
  })
);

router.post(
  '/forgot-password',
  asyncHandler(async (req, res) => {
    const { identifier } = req.body || {};
    if (!identifier?.trim()) {
      return res.status(400).json({ error: 'Student ID or DIU email is required.' });
    }
    const row = await findUserByIdentifier(identifier);
    if (!row) {
      return res.status(404).json({ error: 'No account found for that identifier.' });
    }

    const otp = String(Math.floor(100000 + Math.random() * 900000));
    resetOtps.set(row.email.toLowerCase(), {
      otp,
      expiresAt: Date.now() + 15 * 60 * 1000
    });

    return res.json({
      message: `Verification OTP dispatched to ${row.email}.`,
      demoOtp: otp
    });
  })
);

router.post(
  '/reset-password',
  asyncHandler(async (req, res) => {
    const { identifier, otp, newPassword } = req.body || {};
    if (!identifier?.trim() || !otp?.trim() || !newPassword || newPassword.length < 6) {
      return res
        .status(400)
        .json({ error: 'Identifier, 6-digit OTP, and new password (min 6 chars) are required.' });
    }

    const row = await findUserByIdentifier(identifier);
    if (!row) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    const record = resetOtps.get(row.email.toLowerCase());
    if (!record || record.otp !== otp.trim() || Date.now() > record.expiresAt) {
      return res.status(400).json({ error: 'Invalid or expired OTP.' });
    }

    const passwordHash = bcrypt.hashSync(newPassword, 10);
    await query('UPDATE users SET password_hash = $1 WHERE id = $2::uuid', [passwordHash, row.id]);
    failedLoginTracker.delete(row.id);
    resetOtps.delete(row.email.toLowerCase());

    await recordAuditLog({
      action: 'PASSWORD_RESET',
      target: row.email,
      user: row.full_name,
      role: row.db_role || 'user',
      actorId: row.id,
      entity: 'users',
      entityId: row.id,
      ipAddress: req.ip,
      justification: 'Password reset via OTP verification (FR-AUTH-04)'
    });

    return res.json({ message: 'Password reset successful. You may now sign in.' });
  })
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const row = await findUserById(req.user.id);
    if (!row) {
      return res.status(404).json({ error: 'User not found.' });
    }
    return res.json({ user: mapUserRowToFrontend(row) });
  })
);

router.put(
  '/profile',
  requireAuth,
  asyncHandler(async (req, res) => {
    const row = await findUserById(req.user.id);
    if (!row) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const { name, phone, department, gender, homeDistrict, homeUpazila, address } = req.body || {};

    await query(
      `UPDATE users
       SET full_name = COALESCE($1, full_name),
           phone = COALESCE($2, phone)
       WHERE id = $3::uuid`,
      [name?.trim() || null, phone?.trim() || null, req.user.id]
    );

    if (row.department !== null || department || gender || homeDistrict || homeUpazila || address) {
      const normalizedGender =
        gender && ['male', 'female', 'other'].includes(String(gender).toLowerCase())
          ? String(gender).toLowerCase()
          : null;

      await query(
        `UPDATE student_profiles
         SET department = COALESCE($1, department),
             gender = COALESCE($2::gender_type, gender),
             home_district = COALESCE($3, home_district),
             home_upazila = COALESCE($4, home_upazila),
             address = COALESCE($5, address)
         WHERE user_id = $6::uuid`,
        [
          department || null,
          normalizedGender,
          homeDistrict || null,
          homeUpazila || null,
          address || null,
          req.user.id
        ]
      );
    }

    const updatedRow = await findUserById(req.user.id);
    return res.json({ user: mapUserRowToFrontend(updatedRow) });
  })
);

export default router;
