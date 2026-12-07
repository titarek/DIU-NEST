import { Router } from 'express';
import { query, parseJson } from '../db.js';
import { asyncHandler } from '../middleware/auth.js';

const router = Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `SELECT al.*, u.full_name AS actor_name, r.name::text AS actor_role
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_id
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
       ORDER BY al.created_at DESC, al.id DESC
       LIMIT 200`
    );

    const auditLogs = rows.map((r) => {
      const afterData = parseJson(r.after_data) || {};
      const beforeData = parseJson(r.before_data);
      return {
        id: r.id,
        timestamp: r.created_at ? new Date(r.created_at).toISOString().replace('T', ' ').substring(0, 19) : '',
        user: r.actor_name || afterData.user || 'Authorized User',
        role: r.actor_role || afterData.role || 'System',
        action: r.action,
        target: afterData.target || `${r.entity}:${r.entity_id}`,
        entity: r.entity,
        entityId: r.entity_id,
        beforeData,
        afterData,
        ipAddress: r.ip_address || '127.0.0.1',
        justification: afterData.reason || afterData.justification || 'Recorded system operation'
      };
    });

    res.json({ auditLogs });
  })
);

export default router;
