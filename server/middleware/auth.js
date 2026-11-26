import jwt from 'jsonwebtoken';
import { query } from '../db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'diu-nest-dev-secret-2026';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function normalizeRoleForFrontend(dbRole) {
  if (dbRole === 'hall_admin') return 'warden';
  return dbRole || 'student';
}

export function normalizeRoleForDb(frontendRole) {
  if (frontendRole === 'warden') return 'hall_admin';
  return frontendRole || 'student';
}

export function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      role: user.role,
      email: user.email,
      studentId: user.studentId || user.universityId || null,
      name: user.name
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

export function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

export function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (token) {
    try {
      req.user = jwt.verify(token, JWT_SECRET);
    } catch {
      req.user = null;
    }
  }
  next();
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions for this action.' });
    }
    return next();
  };
}

export function formatTimestamp(date = new Date()) {
  return date.toISOString().replace('T', ' ').substring(0, 19);
}

export async function recordAuditLog({
  action,
  target,
  user,
  role,
  actorId = null,
  entity = 'system',
  entityId = null,
  beforeData = null,
  afterData = null,
  ipAddress = null,
  justification = null
}) {
  const safeActorId = actorId && UUID_REGEX.test(String(actorId)) ? actorId : null;
  const safeEntityId = String(entityId || target || 'system').slice(0, 80);
  const safeIp = ipAddress && ipAddress !== '::1' ? ipAddress.replace(/^::ffff:/, '') : '127.0.0.1';

  const payloadAfter = afterData || {
    target,
    user: user || 'Authorized User',
    role: role || 'System',
    justification: justification || 'System operation'
  };

  const { rows } = await query(
    `INSERT INTO audit_logs (actor_id, action, entity, entity_id, before_data, after_data, ip_address)
     VALUES ($1::uuid, $2, $3, $4, $5::jsonb, $6::jsonb, $7::inet)
     RETURNING id, created_at`,
    [
      safeActorId,
      action,
      entity,
      safeEntityId,
      beforeData ? JSON.stringify(beforeData) : null,
      JSON.stringify(payloadAfter),
      safeIp
    ]
  );

  return {
    id: rows[0]?.id,
    timestamp: rows[0]?.created_at || new Date().toISOString(),
    user: user || 'Authorized User',
    role: role || 'System',
    action,
    target: target || safeEntityId,
    ipAddress: safeIp,
    justification: justification || 'System operation'
  };
}
