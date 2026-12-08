import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { validateSqlSyntaxBasic, runMigrations } from '../db/migrate.js';
import { runSeed } from '../db/seed.js';
import {
  assertValidApplicationTransition,
  InvalidApplicationTransitionError,
  transitionApplicationStatus,
  allocateSeatTransactional,
  NoAvailableSeatError,
  recordIdempotentPayment
} from '../server/repositories/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const schemaSqlPath = path.resolve(__dirname, '../db/migrations/001_init_diu_nest_schema.sql');
const seedSqlPath = path.resolve(__dirname, '../db/seed.sql');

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
    async connect() {
      return client;
    }
  };
}

test('SQL migration & seed files pass syntax dry-run and contain all required tables, constraints, and indexes', async () => {
  const schemaSql = fs.readFileSync(schemaSqlPath, 'utf8');
  const seedSql = fs.readFileSync(seedSqlPath, 'utf8');

  assert.deepEqual(validateSqlSyntaxBasic(schemaSql, '001_init_diu_nest_schema.sql'), []);
  assert.deepEqual(validateSqlSyntaxBasic(seedSql, 'seed.sql'), []);

  const migrationDryRun = await runMigrations({ dryRun: true });
  assert.ok(migrationDryRun.validated.includes('001_init_diu_nest_schema.sql'));

  const seedDryRun = await runSeed({ dryRun: true });
  assert.equal(seedDryRun.dryRun, true);

  const requiredTables = [
    'users',
    'roles',
    'user_roles',
    'student_profiles',
    'application_cycles',
    'applications',
    'application_documents',
    'scoring_rules',
    'score_breakdowns',
    'waitlist_entries',
    'halls',
    'rooms',
    'seats',
    'allocations',
    'fee_structures',
    'payments',
    'notifications',
    'notices',
    'complaints',
    'transfer_requests',
    'settings',
    'audit_logs'
  ];

  for (const table of requiredTables) {
    assert.match(
      schemaSql,
      new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`),
      `Missing table: ${table}`
    );
  }

  // Partial unique indexes
  assert.match(schemaSql, /idx_applications_one_active_per_student_cycle/);
  assert.match(schemaSql, /WHERE status NOT IN \('rejected_ineligible', 'offer_expired_declined'\)/);
  assert.match(schemaSql, /idx_allocations_one_active_per_seat/);
  assert.match(schemaSql, /idx_allocations_one_active_per_application/);
  assert.match(schemaSql, /WHERE status IN \('offered', 'accepted', 'allocated', 'checked_in'\)/);

  // Performance B-tree and GIN indexes
  assert.match(schemaSql, /idx_applications_verification_queue/);
  assert.match(schemaSql, /idx_applications_ranking/);
  assert.match(schemaSql, /total_score DESC/);
  assert.match(schemaSql, /USING GIN \(rules_config\)/);
  assert.match(schemaSql, /USING GIN \(after_data\)/);

  // CGPA check constraint & append-only audit_logs BIGSERIAL
  assert.match(schemaSql, /CHECK \(cgpa >= 0\.00 AND cgpa <= 4\.00\)/);
  assert.match(schemaSql, /id BIGSERIAL PRIMARY KEY/);

  // Verify seed.sql covers every relation (6 enum roles + 10 rows for every other table)
  for (const table of requiredTables) {
    const insertRegex = new RegExp(`INSERT INTO ${table}\\b[\\s\\S]*?(?:ON CONFLICT|;\\r?\\n)`, 'm');
    const match = seedSql.match(insertRegex);
    assert.ok(match, `Missing seed INSERT for table: ${table}`);
    const rowMatches = match[0].match(/^\s+\('/gm) || [];
    const expectedCount = table === 'roles' ? 6 : 10;
    assert.equal(
      rowMatches.length,
      expectedCount,
      `Expected ${expectedCount} seed rows for ${table}, found ${rowMatches.length}`
    );
  }
});

test('Application Status State Machine enforces valid transitions and logs before/after snapshots to audit_logs', async () => {
  assert.doesNotThrow(() => assertValidApplicationTransition('draft', 'submitted'));
  assert.doesNotThrow(() => assertValidApplicationTransition('seat_offered', 'seat_accepted_payment'));
  assert.throws(
    () => assertValidApplicationTransition('draft', 'allocated_checked_in'),
    InvalidApplicationTransitionError
  );

  // Valid transactional transition
  const validPool = createMockPool((sql) => {
    if (sql.startsWith('SELECT * FROM applications WHERE id = $1 FOR UPDATE')) {
      return {
        rows: [{ id: 'app-1', status: 'submitted', total_score: null, rank: null }],
        rowCount: 1
      };
    }
    if (sql.startsWith('UPDATE applications')) {
      return {
        rows: [{ id: 'app-1', status: 'under_verification', total_score: null, rank: null }],
        rowCount: 1
      };
    }
    return { rows: [], rowCount: 1 };
  });

  const res = await transitionApplicationStatus(
    { applicationId: 'app-1', toStatus: 'under_verification', actorId: 'officer-1', ipAddress: '127.0.0.1' },
    validPool
  );
  assert.equal(res.previousStatus, 'submitted');
  assert.equal(res.application.status, 'under_verification');
  assert.ok(validPool.executed.some((q) => q.text.startsWith('INSERT INTO audit_logs')));
  assert.equal(validPool.executed.at(-1).text, 'COMMIT');

  // Invalid transactional transition rolls back
  const invalidPool = createMockPool((sql) => {
    if (sql.startsWith('SELECT * FROM applications WHERE id = $1 FOR UPDATE')) {
      return {
        rows: [{ id: 'app-1', status: 'rejected_ineligible', total_score: null, rank: null }],
        rowCount: 1
      };
    }
    return { rows: [], rowCount: 0 };
  });

  await assert.rejects(
    () => transitionApplicationStatus({ applicationId: 'app-1', toStatus: 'seat_offered' }, invalidPool),
    InvalidApplicationTransitionError
  );
  assert.equal(invalidPool.executed.at(-1).text, 'ROLLBACK');
});

test('allocateSeatTransactional acquires FOR UPDATE SKIP LOCKED, reserves seat, inserts allocation, and rolls back when none available', async () => {
  const pool = createMockPool((sql) => {
    if (sql.includes('FOR UPDATE OF s SKIP LOCKED')) {
      return {
        rows: [{ id: 'seat-1', room_id: 'room-1', seat_no: 'A', status: 'available', hall_id: 'hall-1', room_no: '101', room_type: 'quad' }],
        rowCount: 1
      };
    }
    if (sql.startsWith('UPDATE seats')) {
      return { rows: [{ id: 'seat-1', status: 'reserved' }], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO allocations')) {
      return {
        rows: [{ id: 'alloc-1', application_id: 'app-1', seat_id: 'seat-1', status: 'offered', offer_expires_at: '2026-12-09T12:00:00Z' }],
        rowCount: 1
      };
    }
    if (sql.startsWith('SELECT * FROM applications WHERE id = $1 FOR UPDATE')) {
      return { rows: [{ id: 'app-1', status: 'shortlisted', total_score: 88.5, rank: 1 }], rowCount: 1 };
    }
    if (sql.startsWith('UPDATE applications')) {
      return { rows: [{ id: 'app-1', status: 'seat_offered', total_score: 88.5, rank: 1 }], rowCount: 1 };
    }
    return { rows: [], rowCount: 1 };
  });

  const result = await allocateSeatTransactional(
    { applicationId: 'app-1', hallId: 'hall-1', roomType: 'quad', actorId: 'admin-1' },
    pool
  );

  assert.equal(result.seat.status, 'reserved');
  assert.equal(result.allocation.status, 'offered');
  assert.equal(result.application.status, 'seat_offered');
  assert.ok(pool.executed.some((q) => q.text.includes('FOR UPDATE OF s SKIP LOCKED')));
  assert.equal(pool.executed.at(-1).text, 'COMMIT');

  // No available seat -> rolls back
  const emptyPool = createMockPool(() => ({ rows: [], rowCount: 0 }));
  await assert.rejects(
    () => allocateSeatTransactional({ applicationId: 'app-2', hallId: 'hall-1' }, emptyPool),
    NoAvailableSeatError
  );
  assert.equal(emptyPool.executed.at(-1).text, 'ROLLBACK');

  // Existing active allocation for student/application -> rejects with ALREADY_ALLOCATED and rolls back
  const alreadyPool = createMockPool((sql) => {
    if (sql.includes('FROM allocations al')) {
      return { rows: [{ id: 'alloc-existing', seat_id: 'seat-1' }], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  });
  await assert.rejects(
    () => allocateSeatTransactional({ applicationId: 'app-3', hallId: 'hall-1' }, alreadyPool),
    (err) => err.code === 'ALREADY_ALLOCATED' && err.statusCode === 409
  );
  assert.equal(alreadyPool.executed.at(-1).text, 'ROLLBACK');
});

test('recordIdempotentPayment uses ON CONFLICT DO NOTHING and prevents double-crediting duplicate callbacks', async () => {
  // First callback succeeds and accepts allocation
  const firstPool = createMockPool((sql) => {
    if (sql.startsWith('INSERT INTO payments')) {
      return {
        rows: [{
          id: 'pay-1',
          allocation_id: 'alloc-1',
          user_id: 'user-1',
          fee_type: 'confirmation',
          amount: '3000.00',
          gateway: 'SSLCommerz',
          gateway_txn_id: 'TXN-IDEMPOTENT-001',
          status: 'success'
        }],
        rowCount: 1
      };
    }
    if (sql.startsWith('UPDATE allocations')) {
      return { rows: [{ id: 'alloc-1', application_id: 'app-1', status: 'accepted' }], rowCount: 1 };
    }
    if (sql.startsWith('SELECT * FROM applications WHERE id = $1 FOR UPDATE')) {
      return { rows: [{ id: 'app-1', status: 'seat_offered', total_score: 88.5, rank: 1 }], rowCount: 1 };
    }
    if (sql.startsWith('UPDATE applications')) {
      return { rows: [{ id: 'app-1', status: 'seat_accepted_payment', total_score: 88.5, rank: 1 }], rowCount: 1 };
    }
    return { rows: [], rowCount: 1 };
  });

  const first = await recordIdempotentPayment(
    {
      allocationId: 'alloc-1',
      userId: 'user-1',
      feeType: 'confirmation',
      amount: 3000,
      gateway: 'SSLCommerz',
      gatewayTxnId: 'TXN-IDEMPOTENT-001'
    },
    firstPool
  );
  assert.equal(first.duplicate, false);
  assert.equal(first.allocation.status, 'accepted');
  assert.ok(firstPool.executed.some((q) => q.text.includes('ON CONFLICT (gateway_txn_id) DO NOTHING')));

  // Duplicate callback returns existing row without updating allocations or writing duplicate audit logs
  const dupPool = createMockPool((sql) => {
    if (sql.startsWith('INSERT INTO payments')) {
      return { rows: [], rowCount: 0 };
    }
    if (sql.startsWith('SELECT * FROM payments WHERE gateway_txn_id = $1')) {
      return {
        rows: [{ id: 'pay-1', gateway_txn_id: 'TXN-IDEMPOTENT-001', status: 'success' }],
        rowCount: 1
      };
    }
    return { rows: [], rowCount: 0 };
  });

  const second = await recordIdempotentPayment(
    {
      allocationId: 'alloc-1',
      userId: 'user-1',
      feeType: 'confirmation',
      amount: 3000,
      gateway: 'SSLCommerz',
      gatewayTxnId: 'TXN-IDEMPOTENT-001'
    },
    dupPool
  );
  assert.equal(second.duplicate, true);
  assert.equal(second.payment.id, 'pay-1');
  assert.ok(!dupPool.executed.some((q) => q.text.startsWith('UPDATE allocations')));
});
