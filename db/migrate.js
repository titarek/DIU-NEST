import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDirectClient } from '../server/db/neonClient.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsDir = path.join(__dirname, 'migrations');

export function validateSqlSyntaxBasic(sql, filename) {
  const errors = [];

  // Strip SQL single-line comments (-- ...)
  const stripped = sql.replace(/--.*$/gm, '');

  // Check balanced dollar-quote blocks ($$)
  const dollarQuotes = (stripped.match(/\$\$/g) || []).length;
  if (dollarQuotes % 2 !== 0) {
    errors.push(`${filename}: Unbalanced $$ dollar-quote delimiter (count=${dollarQuotes})`);
  }

  // Check balanced parentheses outside single-quoted strings
  let depth = 0;
  let inSingleQuote = false;
  for (let i = 0; i < stripped.length; i += 1) {
    const ch = stripped[i];
    if (ch === "'" && stripped[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      continue;
    }
    if (!inSingleQuote) {
      if (ch === '(') depth += 1;
      if (ch === ')') depth -= 1;
      if (depth < 0) {
        errors.push(`${filename}: Unexpected closing parenthesis at character offset ${i}`);
        break;
      }
    }
  }
  if (inSingleQuote) {
    errors.push(`${filename}: Unterminated single-quoted string literal`);
  }
  if (depth !== 0) {
    errors.push(`${filename}: Unbalanced parentheses (net depth=${depth})`);
  }

  return errors;
}

export async function runMigrations({ dryRun = false } = {}) {
  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  if (files.length === 0) {
    console.log('No SQL migration files found.');
    return { applied: [], validated: [] };
  }

  const validated = [];
  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const errors = validateSqlSyntaxBasic(sql, file);
    if (errors.length > 0) {
      throw new Error(`SQL validation failed:\n${errors.join('\n')}`);
    }
    validated.push(file);
  }

  if (dryRun) {
    console.log(`[DRY-RUN] Validated ${validated.length} migration file(s) with 0 syntax errors:`);
    for (const file of validated) {
      console.log(`  - ${file}`);
    }
    return { applied: [], validated };
  }

  const client = createDirectClient();
  await client.connect();
  const applied = [];

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const { rows } = await client.query('SELECT filename FROM schema_migrations');
    const alreadyApplied = new Set(rows.map((r) => r.filename));

    for (const file of files) {
      if (alreadyApplied.has(file)) {
        console.log(`Skipping already applied migration: ${file}`);
        continue;
      }

      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      console.log(`Applying migration via DIRECT_URL: ${file}`);

      await client.query('BEGIN');
      try {
        await client.query("SET LOCAL TIME ZONE 'UTC'");
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
        applied.push(file);
        console.log(`Applied: ${file}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${file} failed: ${err.message}`);
      }
    }
  } finally {
    await client.end();
  }

  return { applied, validated };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const dryRun = process.argv.includes('--dry-run');
  runMigrations({ dryRun }).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
