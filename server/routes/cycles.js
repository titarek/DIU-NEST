import { Router } from 'express';
import { query, parseJson, withTransaction } from '../db.js';
import {
  asyncHandler,
  requireAuth,
  requireRole,
  optionalAuth,
  recordAuditLog
} from '../middleware/auth.js';
import { allocateSeatTransactional } from '../repositories/index.js';
import {
  DEFAULT_SCORING_WEIGHTS,
  validateCyclePayload,
  validateScoringWeights
} from '../services/cycleValidationService.js';

const PROVOST_ADMIN_ROLES = ['provost', 'super_admin', 'hall_admin', 'warden'];
const router = Router();

function mapCycleRow(row, rules = [], extensions = []) {
  const rulesConfig = parseJson(row.rules_config) || {};
  const targetHalls = parseJson(row.target_halls) || [];
  const seatQuotas = parseJson(row.seat_quotas) || {};

  const weightMap = { ...DEFAULT_SCORING_WEIGHTS };
  if (rules.length > 0) {
    for (const r of rules) {
      weightMap[r.criterion] = Number(r.weight);
    }
  }

  return {
    id: row.id,
    term: row.academic_term,
    title: row.name,
    status: row.status,
    applicationStart: row.open_at ? new Date(row.open_at).toISOString().substring(0, 10) : null,
    applicationEnd: row.close_at ? new Date(row.close_at).toISOString().substring(0, 10) : null,
    openAt: row.open_at,
    closeAt: row.close_at,
    targetHalls,
    seatQuotas,
    rulesConfig,
    eligibilityRules: {
      minCgpa: Number(rulesConfig.min_cgpa ?? 2.5),
      genderRestricted: rulesConfig.gender_restricted ?? true,
      excludeActiveAllocation: rulesConfig.exclude_active_allocation ?? true,
      requireCompleteProfile: rulesConfig.require_complete_profile ?? true,
      eligibleDepartments: rulesConfig.eligible_departments || []
    },
    requiredDocuments: (rulesConfig.required_documents_config || [
      { key: 'photograph', label: 'Passport-Size Photograph', isMandatory: false, maxSizeMb: 3 }
    ]).filter((d) => d.key !== 'id_card' && d.key !== 'admission_proof'),
    scoringWeights: {
      academic_cgpa: weightMap.academic_cgpa ?? 40,
      home_distance: weightMap.home_distance ?? 30,
      financial_need: weightMap.financial_need ?? 20,
      semester_seniority: weightMap.semester_seniority ?? 10,
      // Legacy UI aliases
      cgpaWeight: weightMap.academic_cgpa ?? 40,
      distanceWeight: weightMap.home_distance ?? 30,
      financialNeedWeight: weightMap.financial_need ?? 20,
      seniorityWeight: weightMap.semester_seniority ?? 10
    },
    deadlineExtensions: extensions.map((ext) => ({
      id: ext.id,
      previousCloseAt: ext.previous_close_at,
      newCloseAt: ext.new_close_at,
      reason: ext.reason,
      extendedBy: ext.extended_by_name || 'Provost / Admin',
      extendedAt: ext.extended_at
    }))
  };
}

async function fetchHydratedCycleById(id) {
  const [{ rows: cycleRows }, { rows: ruleRows }, { rows: extRows }] = await Promise.all([
    query('SELECT * FROM application_cycles WHERE id = $1::uuid', [id]),
    query('SELECT * FROM scoring_rules WHERE cycle_id = $1::uuid', [id]),
    query(
      `SELECT ext.*, u.full_name AS extended_by_name
       FROM cycle_deadline_extensions ext
       LEFT JOIN users u ON u.id = ext.extended_by
       WHERE ext.cycle_id = $1::uuid
       ORDER BY ext.extended_at DESC`,
      [id]
    )
  ]);
  if (cycleRows.length === 0) return null;
  return mapCycleRow(cycleRows[0], ruleRows, extRows);
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const [{ rows: cycleRows }, { rows: ruleRows }, { rows: extRows }] = await Promise.all([
      query('SELECT * FROM application_cycles ORDER BY open_at DESC'),
      query('SELECT * FROM scoring_rules'),
      query(
        `SELECT ext.*, u.full_name AS extended_by_name
         FROM cycle_deadline_extensions ext
         LEFT JOIN users u ON u.id = ext.extended_by
         ORDER BY ext.extended_at DESC`
      )
    ]);

    const rulesByCycle = new Map();
    for (const r of ruleRows) {
      if (!rulesByCycle.has(r.cycle_id)) rulesByCycle.set(r.cycle_id, []);
      rulesByCycle.get(r.cycle_id).push(r);
    }

    const extByCycle = new Map();
    for (const e of extRows) {
      if (!extByCycle.has(e.cycle_id)) extByCycle.set(e.cycle_id, []);
      extByCycle.get(e.cycle_id).push(e);
    }

    const cycles = cycleRows.map((c) =>
      mapCycleRow(c, rulesByCycle.get(c.id) || [], extByCycle.get(c.id) || [])
    );
    res.json({ cycles });
  })
);

router.post(
  '/',
  requireAuth,
  requireRole(...PROVOST_ADMIN_ROLES),
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const openAt = body.openAt || body.applicationStart || new Date().toISOString();
    const closeAt =
      body.closeAt ||
      body.applicationEnd ||
      new Date(Date.now() + 21 * 86400000).toISOString();

    const validation = validateCyclePayload({
      title: body.title,
      term: body.term,
      openAt,
      closeAt,
      seatQuotas: body.seatQuotas
    });
    if (!validation.valid) {
      return res.status(400).json({ error: validation.errors[0], errors: validation.errors });
    }

    const validStatuses = ['draft', 'scheduled', 'open', 'closed', 'ranked', 'published', 'completed', 'archived'];
    const status = validStatuses.includes(String(body.status || '').toLowerCase())
      ? String(body.status).toLowerCase()
      : 'draft';

    const scoringWeights = body.scoringWeights || { ...DEFAULT_SCORING_WEIGHTS };
    if (status === 'scheduled' || status === 'open') {
      const weightCheck = validateScoringWeights(scoringWeights);
      if (!weightCheck.valid) {
        return res.status(400).json({ error: weightCheck.error });
      }
    }

    const rulesConfig = {
      min_cgpa: Number(body.eligibilityRules?.minCgpa ?? 2.5),
      gender_restricted: body.eligibilityRules?.genderRestricted ?? true,
      exclude_active_allocation: body.eligibilityRules?.excludeActiveAllocation ?? true,
      require_complete_profile: body.eligibilityRules?.requireCompleteProfile ?? true,
      eligible_departments: body.eligibilityRules?.eligibleDepartments || [],
      required_documents: (body.requiredDocuments || [])
        .filter((d) => d.isMandatory !== false)
        .map((d) => d.key),
      required_documents_config: body.requiredDocuments || [
        { key: 'photograph', label: 'Passport-Size Photograph', isMandatory: false, maxSizeMb: 3 }
      ],
      offer_validity_hours: Number(body.offerValidityHours || 48)
    };

    const cycleId = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO application_cycles (
           name, academic_term, open_at, close_at, status, rules_config, target_halls, seat_quotas
         ) VALUES ($1, $2, $3::timestamptz, $4::timestamptz, $5::cycle_status, $6::jsonb, $7::jsonb, $8::jsonb)
         RETURNING id`,
        [
          body.title.trim(),
          body.term.trim(),
          new Date(openAt).toISOString(),
          new Date(closeAt).toISOString(),
          status,
          JSON.stringify(rulesConfig),
          JSON.stringify(body.targetHalls || []),
          JSON.stringify(body.seatQuotas || {})
        ]
      );
      const id = rows[0].id;

      for (const [criterion, weight] of Object.entries(scoringWeights)) {
        await client.query(
          `INSERT INTO scoring_rules (cycle_id, criterion, weight)
           VALUES ($1::uuid, $2, $3)
           ON CONFLICT (cycle_id, criterion) DO UPDATE SET weight = EXCLUDED.weight`,
          [id, criterion, Number(weight)]
        );
      }
      return id;
    });

    const cycle = await fetchHydratedCycleById(cycleId);

    await recordAuditLog({
      action: 'CYCLE_CREATED',
      target: cycle.title,
      user: req.user.name,
      role: req.user.role,
      actorId: req.user.id,
      entity: 'application_cycles',
      entityId: cycle.id,
      ipAddress: req.ip,
      justification: `Created application cycle for ${cycle.term} (${status})`
    });

    return res.status(201).json({ cycle });
  })
);

router.put(
  '/:id',
  requireAuth,
  requireRole(...PROVOST_ADMIN_ROLES),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const body = req.body || {};

    const { rows: existingRows } = await query(
      'SELECT * FROM application_cycles WHERE id = $1::uuid',
      [id]
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Cycle not found.' });
    }
    const existing = existingRows[0];

    const openAt = body.openAt || existing.open_at;
    const closeAt = body.closeAt || existing.close_at;
    const validation = validateCyclePayload({
      title: body.title ?? existing.name,
      term: body.term ?? existing.academic_term,
      openAt,
      closeAt,
      seatQuotas: body.seatQuotas
    });
    if (!validation.valid) {
      return res.status(400).json({ error: validation.errors[0], errors: validation.errors });
    }

    if (body.scoringWeights) {
      const weightCheck = validateScoringWeights(body.scoringWeights);
      if (!weightCheck.valid) {
        return res.status(400).json({ error: weightCheck.error });
      }
    }

    // Protect active/published cycles from lowering quotas below already-allocated seats
    if (['open', 'ranked', 'published'].includes(existing.status) && body.seatQuotas) {
      const { rows: allocCounts } = await query(
        `SELECT r.hall_id, COUNT(al.id)::int AS allocated
         FROM allocations al
         INNER JOIN applications app ON app.id = al.application_id
         INNER JOIN seats s ON s.id = al.seat_id
         INNER JOIN rooms r ON r.id = s.room_id
         WHERE app.cycle_id = $1::uuid
           AND al.status IN ('offered', 'accepted', 'allocated', 'checked_in')
         GROUP BY r.hall_id`,
        [id]
      );
      for (const row of allocCounts) {
        const nextQuota = Number(body.seatQuotas[row.hall_id]?.total ?? body.seatQuotas[row.hall_id] ?? Infinity);
        if (nextQuota < row.allocated) {
          return res.status(409).json({
            error: `Cannot reduce quota for hall ${row.hall_id} below ${row.allocated} already-allocated seats.`
          });
        }
      }
    }

    const existingConfig = parseJson(existing.rules_config) || {};
    const nextConfig = {
      ...existingConfig,
      ...(body.eligibilityRules
        ? {
            min_cgpa: Number(body.eligibilityRules.minCgpa ?? 2.5),
            gender_restricted: body.eligibilityRules.genderRestricted ?? true,
            exclude_active_allocation: body.eligibilityRules.excludeActiveAllocation ?? true,
            require_complete_profile: body.eligibilityRules.requireCompleteProfile ?? true,
            eligible_departments: body.eligibilityRules.eligibleDepartments || []
          }
        : {}),
      ...(body.requiredDocuments
        ? {
            required_documents: body.requiredDocuments
              .filter((d) => d.isMandatory !== false)
              .map((d) => d.key),
            required_documents_config: body.requiredDocuments
          }
        : {})
    };

    await withTransaction(async (client) => {
      await client.query(
        `UPDATE application_cycles
         SET name = $1,
             academic_term = $2,
             open_at = $3::timestamptz,
             close_at = $4::timestamptz,
             rules_config = $5::jsonb,
             target_halls = $6::jsonb,
             seat_quotas = $7::jsonb,
             updated_at = NOW()
         WHERE id = $8::uuid`,
        [
          (body.title ?? existing.name).trim(),
          (body.term ?? existing.academic_term).trim(),
          new Date(openAt).toISOString(),
          new Date(closeAt).toISOString(),
          JSON.stringify(nextConfig),
          JSON.stringify(body.targetHalls ?? parseJson(existing.target_halls) ?? []),
          JSON.stringify(body.seatQuotas ?? parseJson(existing.seat_quotas) ?? {}),
          id
        ]
      );

      if (body.scoringWeights) {
        await client.query('DELETE FROM scoring_rules WHERE cycle_id = $1::uuid', [id]);
        for (const [criterion, weight] of Object.entries(body.scoringWeights)) {
          await client.query(
            `INSERT INTO scoring_rules (cycle_id, criterion, weight)
             VALUES ($1::uuid, $2, $3)`,
            [id, criterion, Number(weight)]
          );
        }
      }
    });

    const cycle = await fetchHydratedCycleById(id);
    await recordAuditLog({
      action: 'CYCLE_UPDATED',
      target: cycle.title,
      user: req.user.name,
      role: req.user.role,
      actorId: req.user.id,
      entity: 'application_cycles',
      entityId: id,
      ipAddress: req.ip,
      justification: 'Updated cycle configuration, rules, or quotas'
    });

    return res.json({ cycle });
  })
);

router.patch(
  '/:id/status',
  requireAuth,
  requireRole(...PROVOST_ADMIN_ROLES),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status } = req.body || {};
    const validStatuses = ['draft', 'scheduled', 'open', 'closed', 'ranked', 'published', 'completed', 'archived'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: `Invalid cycle status '${status}'.` });
    }

    if (status === 'scheduled' || status === 'open') {
      const { rows: ruleRows } = await query(
        'SELECT criterion, weight FROM scoring_rules WHERE cycle_id = $1::uuid',
        [id]
      );
      const weights = Object.fromEntries(ruleRows.map((r) => [r.criterion, Number(r.weight)]));
      const check = validateScoringWeights(
        Object.keys(weights).length > 0 ? weights : DEFAULT_SCORING_WEIGHTS
      );
      if (!check.valid) {
        return res.status(400).json({ error: check.error });
      }
    }

    const { rows } = await query(
      `UPDATE application_cycles
       SET status = $1::cycle_status, updated_at = NOW()
       WHERE id = $2::uuid
       RETURNING id`,
      [status, id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Cycle not found.' });

    const cycle = await fetchHydratedCycleById(id);
    await recordAuditLog({
      action: 'CYCLE_STATUS_CHANGED',
      target: cycle.title,
      user: req.user.name,
      role: req.user.role,
      actorId: req.user.id,
      entity: 'application_cycles',
      entityId: id,
      afterData: { status },
      ipAddress: req.ip,
      justification: `Transitioned cycle status to ${status}`
    });

    return res.json({ cycle });
  })
);

router.post(
  '/:id/clone',
  requireAuth,
  requireRole(...PROVOST_ADMIN_ROLES),
  asyncHandler(async (req, res) => {
    const { rows } = await query('SELECT * FROM application_cycles WHERE id = $1::uuid', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Source cycle not found.' });

    const source = rows[0];
    const { rows: sourceRules } = await query(
      'SELECT criterion, weight, config FROM scoring_rules WHERE cycle_id = $1::uuid',
      [source.id]
    );

    const openAt = new Date(Date.now() + 7 * 86400000);
    const closeAt = new Date(Date.now() + 28 * 86400000);

    const clonedId = await withTransaction(async (client) => {
      const { rows: inserted } = await client.query(
        `INSERT INTO application_cycles (
           name, academic_term, open_at, close_at, status, rules_config, target_halls, seat_quotas
         ) VALUES ($1, $2, $3::timestamptz, $4::timestamptz, 'draft', $5::jsonb, $6::jsonb, $7::jsonb)
         RETURNING id`,
        [
          req.body?.title || `Copy of ${source.name}`,
          req.body?.term || 'TBD',
          openAt.toISOString(),
          closeAt.toISOString(),
          JSON.stringify(parseJson(source.rules_config) || {}),
          JSON.stringify(parseJson(source.target_halls) || []),
          JSON.stringify(parseJson(source.seat_quotas) || {})
        ]
      );
      const newId = inserted[0].id;

      for (const r of sourceRules) {
        await client.query(
          `INSERT INTO scoring_rules (cycle_id, criterion, weight, config)
           VALUES ($1::uuid, $2, $3, $4::jsonb)`,
          [newId, r.criterion, r.weight, JSON.stringify(parseJson(r.config) || {})]
        );
      }
      return newId;
    });

    const cloned = await fetchHydratedCycleById(clonedId);

    await recordAuditLog({
      action: 'CYCLE_CLONED',
      target: cloned.title,
      user: req.user.name,
      role: req.user.role,
      actorId: req.user.id,
      entity: 'application_cycles',
      entityId: cloned.id,
      ipAddress: req.ip,
      justification: `Deep-cloned configuration from ${source.id} into draft`
    });

    return res.status(201).json({ cycle: cloned });
  })
);

router.patch(
  '/:id/deadline',
  requireAuth,
  requireRole(...PROVOST_ADMIN_ROLES),
  asyncHandler(async (req, res) => {
    const { applicationEnd, newCloseAt, reason } = req.body || {};
    const targetClose = newCloseAt || applicationEnd;
    if (!targetClose || !reason?.trim()) {
      return res.status(400).json({ error: 'New deadline timestamp and mandatory reason are required (FR-CYC-04).' });
    }

    const nextCloseDate = new Date(targetClose);
    if (Number.isNaN(nextCloseDate.getTime()) || nextCloseDate.getTime() <= Date.now()) {
      return res.status(400).json({ error: 'Extended deadline must be a valid future date/time.' });
    }

    const { rows: existingRows } = await query(
      'SELECT * FROM application_cycles WHERE id = $1::uuid',
      [req.params.id]
    );
    if (existingRows.length === 0) return res.status(404).json({ error: 'Cycle not found.' });
    const existing = existingRows[0];

    await withTransaction(async (client) => {
      const nextStatus = existing.status === 'closed' ? 'open' : existing.status;

      await client.query(
        `UPDATE application_cycles
         SET close_at = $1::timestamptz,
             status = $2::cycle_status,
             updated_at = NOW()
         WHERE id = $3::uuid`,
        [nextCloseDate.toISOString(), nextStatus, req.params.id]
      );

      await client.query(
        `INSERT INTO cycle_deadline_extensions (
           cycle_id, previous_close_at, new_close_at, reason, extended_by
         ) VALUES ($1::uuid, $2::timestamptz, $3::timestamptz, $4, $5::uuid)`,
        [req.params.id, existing.close_at, nextCloseDate.toISOString(), reason.trim(), req.user.id]
      );

      // Notify students with in-progress drafts in this cycle
      await client.query(
        `INSERT INTO notifications (user_id, channel, title, body, sent_at)
         SELECT DISTINCT student_id, 'in_app', $2, $3, NOW()
         FROM applications
         WHERE cycle_id = $1::uuid AND status = 'draft'`,
        [
          req.params.id,
          `Deadline Extended: ${existing.name}`,
          `The application deadline has been extended to ${nextCloseDate.toISOString()}. Reason: ${reason.trim()}`
        ]
      );
    });

    const cycle = await fetchHydratedCycleById(req.params.id);

    await recordAuditLog({
      action: 'CYCLE_DEADLINE_EXTENDED',
      target: `${cycle.title} (-> ${nextCloseDate.toISOString()})`,
      user: req.user.name,
      role: req.user.role,
      actorId: req.user.id,
      entity: 'application_cycles',
      entityId: cycle.id,
      beforeData: { closeAt: existing.close_at, status: existing.status },
      afterData: { closeAt: nextCloseDate.toISOString(), status: cycle.status, reason: reason.trim() },
      ipAddress: req.ip,
      justification: reason.trim()
    });

    return res.json({ cycle });
  })
);

router.patch(
  '/:id/weights',
  requireAuth,
  requireRole(...PROVOST_ADMIN_ROLES),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { scoringWeights = {}, justification } = req.body || {};

    const normalized = {
      academic_cgpa: Number(scoringWeights.academic_cgpa ?? scoringWeights.cgpaWeight ?? 40),
      home_distance: Number(scoringWeights.home_distance ?? scoringWeights.distanceWeight ?? 30),
      financial_need: Number(scoringWeights.financial_need ?? scoringWeights.financialNeedWeight ?? 20),
      semester_seniority: Number(scoringWeights.semester_seniority ?? scoringWeights.seniorityWeight ?? 10)
    };

    const weightCheck = validateScoringWeights(normalized);
    if (!weightCheck.valid) {
      return res.status(400).json({ error: weightCheck.error });
    }

    const { rows } = await query('SELECT * FROM application_cycles WHERE id = $1::uuid', [id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Cycle not found.' });

    for (const [criterion, weight] of Object.entries(normalized)) {
      await query(
        `INSERT INTO scoring_rules (cycle_id, criterion, weight)
         VALUES ($1::uuid, $2, $3)
         ON CONFLICT (cycle_id, criterion) DO UPDATE SET weight = EXCLUDED.weight`,
        [id, criterion, weight]
      );
    }

    const cycle = await fetchHydratedCycleById(id);

    await recordAuditLog({
      action: 'SCORING_WEIGHTS_UPDATED',
      target: `Cycle ${id}`,
      user: req.user.name,
      role: req.user.role,
      actorId: req.user.id,
      entity: 'scoring_rules',
      entityId: id,
      afterData: normalized,
      ipAddress: req.ip,
      justification: justification || 'Syndicate policy revision'
    });

    return res.json({ cycle });
  })
);

router.post(
  '/:id/run-allocation',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { rows: cycleRows } = await query('SELECT * FROM application_cycles WHERE id = $1::uuid', [id]);
    if (cycleRows.length === 0) {
      return res.status(404).json({ error: 'Cycle not found.' });
    }

    const { rows: candidates } = await query(
      `SELECT id, preferred_hall_id, room_type
       FROM applications
       WHERE cycle_id = $1::uuid
         AND status IN ('verified', 'scored_ranked', 'shortlisted')
       ORDER BY total_score DESC NULLS LAST, submitted_at ASC`,
      [id]
    );

    let offersCreated = 0;
    let waitlistedCount = 0;

    for (const app of candidates) {
      if (!app.preferred_hall_id) {
        waitlistedCount += 1;
        continue;
      }
      try {
        await allocateSeatTransactional({
          applicationId: app.id,
          hallId: app.preferred_hall_id,
          roomType: app.room_type,
          actorId: req.user?.id || null,
          ipAddress: req.ip
        });
        offersCreated += 1;
      } catch {
        waitlistedCount += 1;
        await query(
          `INSERT INTO waitlist_entries (cycle_id, application_id, hall_id, rank_position, status)
           VALUES ($1::uuid, $2::uuid, $3::uuid, $4, 'waiting')
           ON CONFLICT (application_id) DO NOTHING`,
          [id, app.id, app.preferred_hall_id, waitlistedCount]
        );
      }
    }

    await query(
      "UPDATE application_cycles SET status = 'ranked', updated_at = NOW() WHERE id = $1::uuid",
      [id]
    );

    const summary = {
      processed: candidates.length,
      offersCreated,
      waitlistedCount
    };

    await recordAuditLog({
      action: 'SMART_ALLOCATION_EXECUTED',
      target: cycleRows[0].name,
      user: req.user?.name || 'Provost Authority',
      role: req.user?.role || 'provost',
      actorId: req.user?.id || null,
      entity: 'application_cycles',
      entityId: id,
      afterData: summary,
      ipAddress: req.ip,
      justification: `Processed ${summary.processed} applications: ${offersCreated} offers, ${waitlistedCount} waitlisted.`
    });

    return res.json({ summary });
  })
);

router.post(
  '/:id/publish-merit',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { justification } = req.body || {};

    const { rows } = await query(
      `UPDATE application_cycles
       SET status = 'published', updated_at = NOW()
       WHERE id = $1::uuid
       RETURNING id`,
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Cycle not found.' });
    }

    const cycle = await fetchHydratedCycleById(id);

    await recordAuditLog({
      action: 'MERIT_LIST_PUBLISHED',
      target: `Cycle ${id}`,
      user: req.user?.name || 'Provost Authority',
      role: req.user?.role || 'provost',
      actorId: req.user?.id || null,
      entity: 'application_cycles',
      entityId: id,
      ipAddress: req.ip,
      justification: justification || 'Final merit rankings approved for public viewing'
    });

    return res.json({ cycle });
  })
);

export default router;
