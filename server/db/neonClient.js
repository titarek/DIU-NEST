import dotenv from 'dotenv';
import fs from 'node:fs';
import pg from 'pg';

if (fs.existsSync('.env.local')) {
  dotenv.config({ path: '.env.local' });
}
dotenv.config();

const { Pool, Client } = pg;

export const APP_TIMEZONE = process.env.APP_TIMEZONE || 'Asia/Dhaka';

const pooledConnectionString =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/diu_nest';

const directConnectionString =
  process.env.DIRECT_URL ||
  process.env.DATABASE_URL_UNPOOLED ||
  pooledConnectionString;

function shouldUseSsl(url) {
  if (process.env.PGSSL === 'false') return false;
  if (process.env.PGSSL === 'true') return true;
  const isLocal = url.includes('localhost') || url.includes('127.0.0.1');
  return !isLocal || url.includes('neon.tech') || url.includes('sslmode=require');
}

/**
 * Runtime connection pool configured for Neon.tech pooled endpoints (-pooler / PgBouncer).
 * Enforces UTC session timezone so all TIMESTAMPTZ values are stored consistently in UTC.
 */
export const neonPool = new Pool({
  connectionString: pooledConnectionString,
  ssl: shouldUseSsl(pooledConnectionString) ? { rejectUnauthorized: false } : false,
  max: Number(process.env.PG_POOL_MAX || 10),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

// Prevent idle client errors (e.g., Neon serverless scale-to-zero) from crashing the process
neonPool.on('error', (err) => {
  console.error('Unexpected Neon PostgreSQL pool error:', err.message);
});

/**
 * Create a direct (non-pooled) client for schema migrations and DDL operations.
 * Avoids PgBouncer transaction-mode locks during migrations.
 */
export function createDirectClient() {
  return new Client({
    connectionString: directConnectionString,
    ssl: shouldUseSsl(directConnectionString) ? { rejectUnauthorized: false } : false,
    connectionTimeoutMillis: 15000
  });
}

/**
 * Execute a parameterized query on the pooled runtime connection.
 */
export function query(text, params = []) {
  return neonPool.query(text, params);
}

/**
 * Execute a callback inside a PostgreSQL transaction with automatic COMMIT / ROLLBACK.
 * Sets session timezone to UTC for deterministic TIMESTAMPTZ handling.
 */
export async function withTransaction(fn, poolOverride = neonPool) {
  const client = await poolOverride.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL TIME ZONE 'UTC'");
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      console.error('Transaction rollback failed:', rollbackErr.message);
    }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Format a UTC Date/ISO timestamp into Asia/Dhaka (UTC+6) display string.
 */
export function formatDhakaTimestamp(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(date);
}

export default neonPool;
