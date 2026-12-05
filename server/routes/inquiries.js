import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, formatTimestamp } from '../middleware/auth.js';

const router = Router();

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { name, email, studentId, subject = 'General Inquiry', message } = req.body || {};

    if (!name?.trim() || !email?.trim() || !message?.trim()) {
      return res.status(400).json({ error: 'Name, email, and message are required.' });
    }

    const id = `inq_${Date.now()}`;
    const ticketNumber = `INQ-${Math.floor(1000 + Math.random() * 9000)}`;
    const createdAt = formatTimestamp();

    await query(
      `INSERT INTO inquiries (id, ticket_number, name, email, student_id, subject, message, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'Open', $8)`,
      [
        id,
        ticketNumber,
        name.trim(),
        email.trim(),
        studentId?.trim() || null,
        subject,
        message.trim(),
        createdAt
      ]
    );

    return res.status(201).json({
      inquiry: {
        id,
        ticketNumber,
        name: name.trim(),
        email: email.trim(),
        studentId: studentId?.trim() || null,
        subject,
        message: message.trim(),
        status: 'Open',
        createdAt
      }
    });
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { rows } = await query('SELECT * FROM inquiries ORDER BY created_at DESC');
    res.json({ inquiries: rows });
  })
);

export default router;
