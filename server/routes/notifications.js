import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, requireAuth } from '../middleware/auth.js';

const router = Router();

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `SELECT id, user_id, channel, title, body, is_read, sent_at, created_at
       FROM notifications
       WHERE user_id = $1::uuid
       ORDER BY created_at DESC
       LIMIT 50`,
      [req.user.id]
    );
    res.json({
      notifications: rows.map((n) => ({
        id: n.id,
        channel: n.channel,
        title: n.title,
        body: n.body,
        isRead: n.is_read,
        sentAt: n.sent_at,
        createdAt: n.created_at
      }))
    });
  })
);

router.patch(
  '/:id/read',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `UPDATE notifications
       SET is_read = TRUE
       WHERE id = $1::uuid AND user_id = $2::uuid
       RETURNING id, is_read`,
      [req.params.id, req.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Notification not found.' });
    }
    return res.json({ notification: rows[0] });
  })
);

export default router;
