import test from 'node:test';
import assert from 'node:assert/strict';

import { canAddSeatToRoom } from '../server/routes/seats.js';
import { isOfferExpired } from '../server/services/offerExpiryService.js';
import { requireRole } from '../server/middleware/auth.js';

test('canAddSeatToRoom enforces room capacity constraint (FR-SEAT-01)', () => {
  assert.equal(canAddSeatToRoom(0, 4), true);
  assert.equal(canAddSeatToRoom(3, 4), true);
  assert.equal(canAddSeatToRoom(4, 4), false);
  assert.equal(canAddSeatToRoom(5, 4), false);
});

test('isOfferExpired rejects expired seat offers accurately (FR-SEAT-03 / FR-SEAT-04)', () => {
  const now = new Date('2026-12-07T12:00:00Z');
  assert.equal(isOfferExpired('2026-12-07T11:59:59Z', now), true);
  assert.equal(isOfferExpired('2026-12-07T12:00:00Z', now), true);
  assert.equal(isOfferExpired('2026-12-07T12:00:01Z', now), false);
});

test('Hall Admin / Provost RBAC blocks students from inventory and maintenance endpoints', () => {
  const middleware = requireRole('hall_admin', 'warden', 'provost', 'super_admin');
  let statusCode = 200;
  let nextCalled = false;
  const res = {
    status(c) {
      statusCode = c;
      return this;
    },
    json() {
      return this;
    }
  };

  middleware({ user: { id: 's1', role: 'student' } }, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(statusCode, 403);

  statusCode = 200;
  middleware({ user: { id: 'a1', role: 'hall_admin' } }, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal(statusCode, 200);
});
