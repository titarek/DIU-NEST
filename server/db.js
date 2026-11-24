import { neonPool, createDirectClient, query, withTransaction } from './db/neonClient.js';

export const pool = neonPool;
export { query, withTransaction };

export function parseJson(value) {
  if (value == null) return null;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export async function initSchema() {
  const client = createDirectClient();
  await client.connect();
  try {
    // Ensure public inquiries table exists alongside normalized 001_init_diu_nest_schema.sql
    await client.query(`
      CREATE TABLE IF NOT EXISTS inquiries (
        id TEXT PRIMARY KEY,
        ticket_number TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        student_id TEXT,
        subject TEXT NOT NULL,
        message TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Open',
        created_at TEXT NOT NULL
      );
    `);
  } finally {
    await client.end();
  }
}

export default pool;
