import bcrypt from 'bcryptjs';
import { query } from './db.js';
import { runMigrations } from '../db/migrate.js';
import { runSeed } from '../db/seed.js';

export async function seedDatabase() {
  await runMigrations();

  const { rows } = await query('SELECT COUNT(*)::int AS count FROM users');
  if (rows[0].count === 0) {
    await runSeed();
  }

  // Ensure seeded users have a valid bcrypt hash for 'diu@2026' if placeholder was inserted
  const { rows: sampleRows } = await query(
    "SELECT id, password_hash FROM users WHERE university_id = '221-15-5001' LIMIT 1"
  );
  if (sampleRows.length > 0 && !bcrypt.compareSync('diu@2026', sampleRows[0].password_hash)) {
    const validHash = bcrypt.hashSync('diu@2026', 10);
    await query(
      "UPDATE users SET password_hash = $1 WHERE university_id LIKE '2__-__-____'",
      [validHash]
    );
  }
}
