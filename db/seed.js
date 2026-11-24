import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDirectClient } from '../server/db/neonClient.js';
import { validateSqlSyntaxBasic } from './migrate.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const seedSqlPath = path.join(__dirname, 'seed.sql');

export async function runSeed({ dryRun = false } = {}) {
  const sql = fs.readFileSync(seedSqlPath, 'utf8');
  const errors = validateSqlSyntaxBasic(sql, 'seed.sql');
  if (errors.length > 0) {
    throw new Error(`Seed SQL validation failed:\n${errors.join('\n')}`);
  }

  if (dryRun) {
    console.log('[DRY-RUN] Validated db/seed.sql with 0 syntax errors.');
    return { dryRun: true };
  }

  const client = createDirectClient();
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL TIME ZONE 'UTC'");
    await client.query(sql);
    await client.query('COMMIT');
    console.log('Seed data applied successfully (roles, halls, rooms, seats, cycle, scoring_rules, fee_structures, settings).');
    return { seeded: true };
  } catch (err) {
    await client.query('ROLLBACK');
    throw new Error(`Seeding failed: ${err.message}`);
  } finally {
    await client.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const dryRun = process.argv.includes('--dry-run');
  runSeed({ dryRun }).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
