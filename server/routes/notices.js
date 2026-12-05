import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, optionalAuth } from '../middleware/auth.js';

const router = Router();

function mapNoticeRow(r) {
  return {
    id: r.id,
    hallId: r.hall_id,
    hallName: r.hall_name || 'All Halls',
    targetRole: r.target_role || 'student',
    category: r.is_pinned ? 'Pinned' : 'General',
    title: r.title,
    content: r.content,
    publishedBy: r.published_by_name || 'Hall Administration',
    publishedAt: r.published_at ? new Date(r.published_at).toISOString().substring(0, 16) : null,
    expiresAt: r.expires_at,
    isPinned: r.is_pinned
  };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `SELECT n.*, h.name AS hall_name, u.full_name AS published_by_name
       FROM notices n
       LEFT JOIN halls h ON h.id = n.hall_id
       LEFT JOIN users u ON u.id = n.published_by
       ORDER BY n.is_pinned DESC, n.published_at DESC`
    );
    res.json({ notices: rows.map(mapNoticeRow) });
  })
);

router.post(
  '/',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { title, content, description, hallId = null, targetRole = 'student', isPinned = false } =
      req.body || {};

    if (!title?.trim()) {
      return res.status(400).json({ error: 'Notice title is required.' });
    }

    const validRoles = [
      'student',
      'hall_admin',
      'verification_officer',
      'provost',
      'accounts_officer',
      'super_admin'
    ];
    const safeRole = validRoles.includes(targetRole) ? targetRole : 'student';

    const { rows } = await query(
      `INSERT INTO notices (hall_id, target_role, title, content, published_by, is_pinned)
       VALUES ($1::uuid, $2::role_name, $3, $4, $5::uuid, $6)
       RETURNING *`,
      [
        hallId || null,
        safeRole,
        title.trim(),
        (content || description || title).trim(),
        req.user?.id || null,
        Boolean(isPinned)
      ]
    );

    res.status(201).json({ notice: mapNoticeRow(rows[0]) });
  })
);

export default router;
