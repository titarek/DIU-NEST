import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_TRIMESTER_FEE_BDT,
  TRIMESTER_DURATION_MONTHS,
  calculateSeatValidUntil,
  computeNextTrimesterPeriod,
  getOccupancyPaymentStatus,
  getTrimesterPeriod,
  isSeatPaymentActive,
  validateTrimesterPayment
} from '../shared/trimester.js';
import {
  assertPaidTrimesterForAllocation,
  recordIdempotentPayment,
  renewSeatTrimester
} from '../server/repositories/paymentRepo.js';

function createMockPool(handler) {
  const executed = [];
  const client = {
    async query(text, params = []) {
      const normalized = text.replace(/\s+/g, ' ').trim();
      executed.push({ text: normalized, params });
      if (normalized === 'BEGIN' || normalized === 'COMMIT' || normalized === 'ROLLBACK' || normalized.startsWith('SET LOCAL TIME ZONE')) {
        return { rows: [], rowCount: 0 };
      }
      return handler(normalized, params, executed);
    },
    release() {}
  };
  return {
    executed,
    async query(text, params = []) {
      return client.query(text, params);
    },
    async connect() {
      return client;
    }
  };
}

test('Trimester period & 4-month seat validity calculation', () => {
  assert.equal(TRIMESTER_DURATION_MONTHS, 4);
  const fall = getTrimesterPeriod(new Date('2026-10-15T00:00:00Z'));
  assert.equal(fall.trimesterName, 'Fall 2026');
  assert.equal(fall.paymentPeriodStart, '2026-09-01');
  assert.equal(fall.paymentPeriodEnd, '2026-12-31');
  assert.equal(fall.seatValidUntil, '2026-12-31');
  assert.equal(fall.nextPaymentDueDate, '2027-01-01');

  assert.equal(calculateSeatValidUntil('2026-01-01', 4), '2026-04-30');
  assert.equal(calculateSeatValidUntil('2026-05-01', 4), '2026-08-31');
});

test('Validation rejects monthly payments and partial trimester amounts', () => {
  const monthlyCheck = validateTrimesterPayment({
    amount: 4500,
    expectedTrimesterFee: DEFAULT_TRIMESTER_FEE_BDT,
    feeType: 'monthly_rent'
  });
  assert.equal(monthlyCheck.valid, false);

  const partialCheck = validateTrimesterPayment({
    amount: 4500,
    expectedTrimesterFee: DEFAULT_TRIMESTER_FEE_BDT,
    feeType: 'trimester_rent'
  });
  assert.equal(partialCheck.valid, false);

  const validCheck = validateTrimesterPayment({
    amount: 18000,
    expectedTrimesterFee: DEFAULT_TRIMESTER_FEE_BDT,
    feeType: 'trimester_rent',
    trimesterName: 'Fall 2026'
  });
  assert.equal(validCheck.valid, true);
});

test('New trimester payment records 4-month period and updates seat allocation validity', async () => {
  const pool = createMockPool((sql) => {
    if (sql.startsWith('INSERT INTO payments')) {
      return {
        rows: [
          {
            id: 'pay-tri-1',
            allocation_id: 'alloc-1',
            user_id: 'stu-1',
            fee_type: 'trimester_rent',
            amount: '18000.00',
            gateway: 'bKash',
            gateway_txn_id: 'TXN-TRI-001',
            status: 'success',
            trimester_name: 'Fall 2026',
            payment_period_start: '2026-09-01',
            payment_period_end: '2026-12-31',
            seat_valid_until: '2026-12-31'
          }
        ],
        rowCount: 1
      };
    }
    if (sql.startsWith('UPDATE allocations')) {
      return {
        rows: [
          {
            id: 'alloc-1',
            application_id: 'app-1',
            status: 'allocated',
            current_trimester: 'Fall 2026',
            seat_valid_until: '2026-12-31'
          }
        ],
        rowCount: 1
      };
    }
    if (sql.startsWith('SELECT status FROM applications')) {
      return { rows: [{ status: 'seat_offered' }], rowCount: 1 };
    }
    if (sql.startsWith('SELECT * FROM applications WHERE id = $1 FOR UPDATE')) {
      return { rows: [{ id: 'app-1', status: 'seat_offered' }], rowCount: 1 };
    }
    if (sql.startsWith('UPDATE applications')) {
      return { rows: [{ id: 'app-1', status: 'seat_accepted_payment' }], rowCount: 1 };
    }
    return { rows: [], rowCount: 1 };
  });

  const res = await recordIdempotentPayment(
    {
      allocationId: 'alloc-1',
      userId: 'stu-1',
      feeType: 'trimester_rent',
      amount: 18000,
      expectedTrimesterFee: 18000,
      gateway: 'bKash',
      gatewayTxnId: 'TXN-TRI-001',
      trimesterName: 'Fall 2026',
      paymentPeriodStart: '2026-09-01',
      paymentPeriodEnd: '2026-12-31',
      seatValidUntil: '2026-12-31'
    },
    pool
  );

  assert.equal(res.duplicate, false);
  assert.equal(res.payment.trimester_name, 'Fall 2026');
  assert.equal(res.allocation.status, 'allocated');
  assert.equal(res.allocation.seat_valid_until, '2026-12-31');
});

test('Seat renewal extends validity to the next 4-month trimester', async () => {
  const futureDate = new Date();
  futureDate.setUTCMonth(futureDate.getUTCMonth() + 1);
  const currentPeriod = getTrimesterPeriod(futureDate);
  const expectedNext = computeNextTrimesterPeriod(currentPeriod.seatValidUntil);

  const pool = createMockPool((sql) => {
    if (sql.startsWith('SELECT al.id, al.status, al.seat_valid_until')) {
      return {
        rows: [
          {
            id: 'alloc-1',
            status: 'checked_in',
            seat_valid_until: currentPeriod.seatValidUntil,
            current_trimester: currentPeriod.trimesterName,
            student_id: 'stu-1'
          }
        ],
        rowCount: 1
      };
    }
    if (sql.startsWith('INSERT INTO payments')) {
      return {
        rows: [
          {
            id: 'pay-ren-1',
            allocation_id: 'alloc-1',
            user_id: 'stu-1',
            fee_type: 'trimester_renewal',
            amount: '18000.00',
            gateway: 'Nagad',
            gateway_txn_id: 'REN-001',
            status: 'success',
            trimester_name: expectedNext.trimesterName,
            payment_period_start: expectedNext.paymentPeriodStart,
            payment_period_end: expectedNext.paymentPeriodEnd,
            seat_valid_until: expectedNext.seatValidUntil
          }
        ],
        rowCount: 1
      };
    }
    if (sql.startsWith('UPDATE allocations')) {
      return {
        rows: [
          {
            id: 'alloc-1',
            application_id: 'app-1',
            status: 'checked_in',
            current_trimester: expectedNext.trimesterName,
            seat_valid_until: expectedNext.seatValidUntil
          }
        ],
        rowCount: 1
      };
    }
    if (sql.startsWith('SELECT status FROM applications')) {
      return { rows: [{ status: 'allocated_checked_in' }], rowCount: 1 };
    }
    return { rows: [], rowCount: 1 };
  });

  const res = await renewSeatTrimester(
    {
      allocationId: 'alloc-1',
      userId: 'stu-1',
      amount: 18000,
      expectedTrimesterFee: 18000,
      gateway: 'Nagad',
      gatewayTxnId: 'REN-001'
    },
    pool
  );

  assert.equal(res.payment.fee_type, 'trimester_renewal');
  assert.equal(res.allocation.seat_valid_until, expectedNext.seatValidUntil);
  assert.equal(res.allocation.current_trimester, expectedNext.trimesterName);
});

test('Expired payment period & invalid allocation check block occupancy without active trimester payment', async () => {
  const now = new Date('2026-12-10T00:00:00Z');
  assert.equal(isSeatPaymentActive('2026-08-31', now), false);
  assert.equal(getOccupancyPaymentStatus('2026-08-31', now), 'expired');
  assert.equal(getOccupancyPaymentStatus('2026-12-20', now), 'expiring_soon');
  assert.equal(getOccupancyPaymentStatus('2027-04-30', now), 'active');
  assert.equal(getOccupancyPaymentStatus(null, now), 'unpaid');

  const expiredPool = createMockPool((sql) => {
    if (sql.startsWith('SELECT al.id, al.seat_valid_until')) {
      return {
        rows: [
          {
            id: 'alloc-expired',
            seat_valid_until: '2025-12-31',
            current_trimester: 'Fall 2025',
            payment_id: 'pay-old',
            payment_status: 'success',
            payment_valid_until: '2025-12-31'
          }
        ],
        rowCount: 1
      };
    }
    return { rows: [], rowCount: 0 };
  });

  await assert.rejects(
    () => assertPaidTrimesterForAllocation('alloc-expired', expiredPool),
    { code: 'TRIMESTER_PAYMENT_REQUIRED' }
  );
});
