export const DEFAULT_SCORING_WEIGHTS = Object.freeze({
  academic_cgpa: 40,
  home_distance: 30,
  financial_need: 20,
  semester_seniority: 10
});

export function validateCyclePayload({ title, name, term, academicTerm, openAt, closeAt, seatQuotas = {} }) {
  const errors = [];
  const cycleName = title ?? name;
  const cycleTerm = term ?? academicTerm;

  if (!cycleName || !String(cycleName).trim()) {
    errors.push('Cycle name is required.');
  }
  if (!cycleTerm || !String(cycleTerm).trim()) {
    errors.push('Academic term is required.');
  }

  const openDate = openAt ? new Date(openAt) : null;
  const closeDate = closeAt ? new Date(closeAt) : null;

  if (!openDate || Number.isNaN(openDate.getTime())) {
    errors.push('Valid openAt date/time is required.');
  }
  if (!closeDate || Number.isNaN(closeDate.getTime())) {
    errors.push('Valid closeAt date/time is required.');
  }
  if (openDate && closeDate && openDate.getTime() >= closeDate.getTime()) {
    errors.push('openAt must be strictly earlier than closeAt.');
  }

  for (const [hallId, quota] of Object.entries(seatQuotas || {})) {
    const num = Number(quota?.total ?? quota);
    if (Number.isNaN(num) || num < 0) {
      errors.push(`Seat quota for hall ${hallId} must be a non-negative number.`);
    }
  }

  return { valid: errors.length === 0, errors };
}

export function validateScoringWeights(weights = {}) {
  const values = Object.values(weights).map((v) => Number(v));
  if (values.length === 0) {
    return { valid: false, error: 'At least one scoring criterion must be configured.' };
  }
  if (values.some((v) => Number.isNaN(v) || v < 0)) {
    return { valid: false, error: 'All scoring weights must be non-negative numbers.' };
  }
  const sum = Number(values.reduce((acc, v) => acc + v, 0).toFixed(2));
  if (Math.abs(sum - 100) > 0.01) {
    return { valid: false, error: `Scoring weights must sum to 100% (currently ${sum}%).` };
  }
  return { valid: true, sum };
}

/**
 * Authoritative runtime window guard (FR-CYC-03).
 */
export function isWithinApplicationWindow(cycle, now = new Date()) {
  if (!cycle) return { allowed: false, reason: 'Application cycle not found.' };
  if (cycle.status !== 'open') {
    return { allowed: false, reason: `Cycle is currently '${cycle.status}', not open.` };
  }
  const nowMs = now.getTime();
  if (cycle.open_at && nowMs < new Date(cycle.open_at).getTime()) {
    return { allowed: false, reason: 'Application window has not opened yet.' };
  }
  if (cycle.close_at && nowMs > new Date(cycle.close_at).getTime()) {
    return { allowed: false, reason: 'Application window has closed.' };
  }
  return { allowed: true };
}
