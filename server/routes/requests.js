import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, optionalAuth } from '../middleware/auth.js';

const router = Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { studentId } = req.query;

    const [{ rows: complaintRows }, { rows: transferRows }] = await Promise.all([
      query(
        `SELECT c.*, u.university_id, u.full_name AS student_name, h.name AS hall_name,
                rm.room_no, assignee.full_name AS assigned_to_name
         FROM complaints c
         INNER JOIN users u ON u.id = c.student_id
         INNER JOIN halls h ON h.id = c.hall_id
         LEFT JOIN rooms rm ON rm.id = c.room_id
         LEFT JOIN users assignee ON assignee.id = c.assigned_to
         ORDER BY c.created_at DESC`
      ),
      query(
        `SELECT tr.*, u.university_id, u.full_name AS student_name,
                th.name AS target_hall_name, ts.seat_no AS target_seat_no,
                reviewer.full_name AS reviewed_by_name
         FROM transfer_requests tr
         INNER JOIN users u ON u.id = tr.student_id
         LEFT JOIN halls th ON th.id = tr.target_hall_id
         LEFT JOIN seats ts ON ts.id = tr.target_seat_id
         LEFT JOIN users reviewer ON reviewer.id = tr.reviewed_by
         ORDER BY tr.created_at DESC`
      )
    ]);

    let requests = [
      ...complaintRows.map((c) => ({
        id: c.id,
        type: 'Maintenance',
        category: c.category,
        studentId: c.university_id,
        studentName: c.student_name,
        hallName: c.hall_name,
        roomNumber: c.room_no || '-',
        title: `${c.category} Issue`,
        description: c.description,
        priority: c.priority,
        submittedAt: c.created_at ? new Date(c.created_at).toISOString().substring(0, 16) : null,
        status: c.status,
        assignedTo: c.assigned_to_name || 'Awaiting Staff Assignment',
        adminNotes: c.resolution_notes || ''
      })),
      ...transferRows.map((tr) => ({
        id: tr.id,
        type: 'Seat Transfer',
        category: 'Hall/Seat Swap',
        studentId: tr.university_id,
        studentName: tr.student_name,
        hallName: tr.target_hall_name || 'Target Hall',
        roomNumber: tr.target_seat_no || '-',
        title: `Transfer Request (${tr.target_hall_name || 'Hall'})`,
        description: tr.reason,
        priority: 'medium',
        submittedAt: tr.created_at ? new Date(tr.created_at).toISOString().substring(0, 16) : null,
        status: tr.status,
        assignedTo: tr.reviewed_by_name || 'Provost Review',
        adminNotes: tr.remarks || ''
      }))
    ].sort((a, b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')));

    if (studentId) {
      requests = requests.filter((r) => r.studentId === studentId);
    }

    res.json({ requests });
  })
);

router.post(
  '/',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const universityId = body.studentId || req.user?.studentId;

    const { rows: userRows } = await query(
      'SELECT id, full_name, university_id FROM users WHERE university_id = $1 OR id::text = $2 LIMIT 1',
      [universityId || '', req.user?.id || '']
    );
    if (userRows.length === 0) {
      return res.status(404).json({ error: 'Student user not found.' });
    }
    const student = userRows[0];

    const { rows: hallRows } = await query('SELECT id, name FROM halls ORDER BY name ASC LIMIT 1');
    const hallId = body.hallId || hallRows[0]?.id;

    const priority = ['low', 'medium', 'high', 'urgent'].includes(
      String(body.priority || '').toLowerCase()
    )
      ? String(body.priority).toLowerCase()
      : 'medium';

    const { rows } = await query(
      `INSERT INTO complaints (student_id, hall_id, category, description, priority, status)
       VALUES ($1::uuid, $2::uuid, $3, $4, $5::complaint_priority, 'open')
       RETURNING *`,
      [
        student.id,
        hallId,
        body.category || body.type || 'General',
        body.description || body.title || 'Maintenance request',
        priority
      ]
    );

    const c = rows[0];
    res.status(201).json({
      request: {
        id: c.id,
        type: 'Maintenance',
        category: c.category,
        studentId: student.university_id,
        studentName: student.full_name,
        hallName: body.hallName || hallRows[0]?.name || 'Hall',
        roomNumber: body.roomNumber || '-',
        title: body.title || `${c.category} Issue`,
        description: c.description,
        priority: c.priority,
        submittedAt: new Date(c.created_at).toISOString().substring(0, 16),
        status: c.status,
        assignedTo: 'Awaiting Staff Assignment',
        adminNotes: ''
      }
    });
  })
);

router.patch(
  '/:id',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status, adminNotes } = req.body || {};

    const complaintStatuses = ['open', 'in_progress', 'resolved', 'closed'];
    const normalizedStatus = String(status || '').toLowerCase().replace(/\s+/g, '_');

    const { rows: compRows } = await query('SELECT * FROM complaints WHERE id = $1::uuid', [id]);
    if (compRows.length > 0) {
      const nextStatus = complaintStatuses.includes(normalizedStatus)
        ? normalizedStatus
        : compRows[0].status;
      const { rows: updated } = await query(
        `UPDATE complaints
         SET status = $1::complaint_status,
             resolution_notes = COALESCE($2, resolution_notes),
             resolved_at = CASE WHEN $1 IN ('resolved', 'closed') THEN NOW() ELSE resolved_at END,
             updated_at = NOW()
         WHERE id = $3::uuid
         RETURNING *`,
        [nextStatus, adminNotes ?? null, id]
      );
      return res.json({ request: updated[0] });
    }

    const transferStatuses = ['pending', 'approved', 'rejected', 'completed', 'cancelled'];
    const { rows: trRows } = await query('SELECT * FROM transfer_requests WHERE id = $1::uuid', [id]);
    if (trRows.length > 0) {
      const nextStatus = transferStatuses.includes(normalizedStatus)
        ? normalizedStatus
        : trRows[0].status;
      const { rows: updated } = await query(
        `UPDATE transfer_requests
         SET status = $1::transfer_status,
             remarks = COALESCE($2, remarks),
             reviewed_by = COALESCE($3::uuid, reviewed_by),
             updated_at = NOW()
         WHERE id = $4::uuid
         RETURNING *`,
        [nextStatus, adminNotes ?? null, req.user?.id || null, id]
      );
      return res.json({ request: updated[0] });
    }

    return res.status(404).json({ error: 'Request not found.' });
  })
);

export default router;
