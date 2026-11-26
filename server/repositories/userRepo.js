import { query } from '../db.js';
import { normalizeRoleForFrontend } from '../middleware/auth.js';

export const USER_SELECT_SQL = `
  SELECT
    u.id,
    u.university_id,
    u.full_name,
    u.email,
    u.email_verified,
    u.phone,
    u.password_hash,
    u.status,
    u.created_at,
    u.last_login_at,
    COALESCE(r.name::text, 'student') AS db_role,
    sp.department,
    sp.program,
    sp.batch,
    sp.semester,
    sp.cgpa,
    sp.gender,
    sp.home_division,
    sp.home_district,
    sp.home_upazila,
    sp.post_office,
    sp.postal_code,
    sp.address,
    sp.distance_km,
    sp.distance_category,
    sp.date_of_birth,
    sp.blood_group,
    sp.nid_or_birth_reg,
    sp.nationality,
    sp.emergency_contact_name,
    sp.emergency_contact_phone,
    sp.guardian_name,
    sp.guardian_relationship,
    sp.guardian_phone,
    sp.guardian_occupation,
    sp.guardian_address,
    sp.income_band,
    sp.photo_url,
    sp.academic_data_locked,
    sp.academic_data_source
  FROM users u
  LEFT JOIN user_roles ur ON ur.user_id = u.id
  LEFT JOIN roles r ON r.id = ur.role_id
  LEFT JOIN student_profiles sp ON sp.user_id = u.id
`;

export function mapUserRowToFrontend(row) {
  const role = normalizeRoleForFrontend(row.db_role);
  const isStudent = role === 'student';

  return {
    id: row.id,
    role,
    dbRole: row.db_role,
    status: row.status,
    name: row.full_name,
    universityId: row.university_id,
    studentId: isStudent ? row.university_id : null,
    officerId: !isStudent ? row.university_id : null,
    email: row.email,
    emailVerified: row.email_verified,
    phone: row.phone,
    avatar: row.photo_url || null,
    department: row.department || (isStudent ? 'CSE' : 'Hall Administration'),
    deptShort: row.department || (isStudent ? 'CSE' : 'ADMIN'),
    program: row.program || null,
    batch: row.batch || null,
    semester: row.semester ? `${row.semester}` : null,
    cgpa: row.cgpa != null ? Number(row.cgpa) : null,
    gender: row.gender || null,
    dateOfBirth: row.date_of_birth
      ? new Date(row.date_of_birth).toISOString().substring(0, 10)
      : '',
    bloodGroup: row.blood_group || '',
    nidOrBirthReg: row.nid_or_birth_reg || '',
    nationality: row.nationality || 'Bangladeshi',
    emergencyContactName: row.emergency_contact_name || '',
    emergencyContactPhone: row.emergency_contact_phone || '',
    homeDivision: row.home_division || '',
    homeDistrict: row.home_district || '',
    homeUpazila: row.home_upazila || '',
    postOffice: row.post_office || '',
    postalCode: row.postal_code || '',
    address: row.address || '',
    distanceKm: row.distance_km != null ? Number(row.distance_km) : null,
    distanceCategory: row.distance_category || null,
    guardianName: row.guardian_name || '',
    guardianRelationship: row.guardian_relationship || '',
    guardianPhone: row.guardian_phone || '',
    guardianOccupation: row.guardian_occupation || '',
    guardianAddress: row.guardian_address || '',
    incomeBand: row.income_band || null,
    photoUrl: row.photo_url || null,
    academicDataLocked: Boolean(row.academic_data_locked),
    academicDataSource: row.academic_data_source || 'student',
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at
  };
}

export async function findUserByIdentifier(identifier) {
  const trimmed = String(identifier || '').trim();
  const { rows } = await query(
    `${USER_SELECT_SQL}
     WHERE LOWER(u.email) = LOWER($1) OR u.university_id = $1
     LIMIT 1`,
    [trimmed]
  );
  return rows[0] || null;
}

export async function findUserById(id) {
  const { rows } = await query(
    `${USER_SELECT_SQL}
     WHERE u.id = $1::uuid
     LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

export async function findUserByRole(dbRole) {
  const { rows } = await query(
    `${USER_SELECT_SQL}
     WHERE r.name = $1::role_name
     ORDER BY u.created_at ASC
     LIMIT 1`,
    [dbRole]
  );
  return rows[0] || null;
}
