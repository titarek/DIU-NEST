import test from 'node:test';
import assert from 'node:assert/strict';

import {
  validateCyclePayload,
  validateScoringWeights,
  isWithinApplicationWindow
} from '../server/services/cycleValidationService.js';

test('validateCyclePayload enforces openAt < closeAt and non-negative seat quotas', () => {
  const valid = validateCyclePayload({
    title: 'Spring 2027',
    term: 'Spring 2027',
    openAt: '2026-12-01T00:00:00Z',
    closeAt: '2027-01-15T23:59:59Z',
    seatQuotas: { 'hall-1': 200 }
  });
  assert.equal(valid.valid, true);

  const inverted = validateCyclePayload({
    title: 'Bad Window',
    term: 'Spring 2027',
    openAt: '2027-02-01T00:00:00Z',
    closeAt: '2027-01-15T00:00:00Z'
  });
  assert.equal(inverted.valid, false);
  assert.ok(inverted.errors.some((e) => e.includes('openAt must be strictly earlier than closeAt')));

  const negQuota = validateCyclePayload({
    title: 'Neg Quota',
    term: 'Spring 2027',
    openAt: '2026-12-01T00:00:00Z',
    closeAt: '2027-01-15T00:00:00Z',
    seatQuotas: { 'hall-1': -10 }
  });
  assert.equal(negQuota.valid, false);
});

test('validateScoringWeights enforces non-negative weights summing to 100%', () => {
  assert.equal(
    validateScoringWeights({
      academic_cgpa: 40,
      home_distance: 30,
      financial_need: 20,
      semester_seniority: 10
    }).valid,
    true
  );

  assert.equal(
    validateScoringWeights({
      academic_cgpa: 50,
      home_distance: 30,
      financial_need: 10,
      semester_seniority: 5
    }).valid,
    false
  );

  assert.equal(
    validateScoringWeights({
      academic_cgpa: 110,
      home_distance: -10
    }).valid,
    false
  );
});

test('isWithinApplicationWindow enforces exact openAt/closeAt boundaries and open status', () => {
  const cycle = {
    status: 'open',
    open_at: '2026-12-01T00:00:00Z',
    close_at: '2026-12-10T23:59:59Z'
  };

  assert.equal(
    isWithinApplicationWindow(cycle, new Date('2026-12-05T12:00:00Z')).allowed,
    true
  );
  assert.equal(
    isWithinApplicationWindow(cycle, new Date('2026-11-30T23:59:59Z')).allowed,
    false
  );
  assert.equal(
    isWithinApplicationWindow(cycle, new Date('2026-12-11T00:00:00Z')).allowed,
    false
  );
  assert.equal(
    isWithinApplicationWindow({ ...cycle, status: 'scheduled' }, new Date('2026-12-05T12:00:00Z')).allowed,
    false
  );
});
