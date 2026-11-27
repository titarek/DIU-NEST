import { query, withTransaction } from '../db.js';
import { expireOffersAndPromoteWaitlist } from './offerExpiryService.js';

/**
 * Synchronizes persisted cycle statuses based on UTC timestamps:
 * - scheduled -> open when open_at <= NOW() AND close_at > NOW()
 * - open -> closed when close_at <= NOW()
 */
export async function syncCycleWindows() {
  return withTransaction(async (client) => {
    const { rows: opened } = await client.query(
      `UPDATE application_cycles
       SET status = 'open', updated_at = NOW()
       WHERE status = 'scheduled'
         AND open_at <= NOW()
         AND close_at > NOW()
       RETURNING id, name, academic_term`
    );

    for (const c of opened) {
      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity, entity_id, before_data, after_data)
         VALUES (NULL, 'cycle.auto_opened', 'application_cycles', $1, '{"status":"scheduled"}'::jsonb, $2::jsonb)`,
        [String(c.id), JSON.stringify({ status: 'open', name: c.name, term: c.academic_term })]
      );
    }

    const { rows: closed } = await client.query(
      `UPDATE application_cycles
       SET status = 'closed', updated_at = NOW()
       WHERE status = 'open'
         AND close_at <= NOW()
       RETURNING id, name, academic_term`
    );

    for (const c of closed) {
      await client.query(
        `INSERT INTO audit_logs (actor_id, action, entity, entity_id, before_data, after_data)
         VALUES (NULL, 'cycle.auto_closed', 'application_cycles', $1, '{"status":"open"}'::jsonb, $2::jsonb)`,
        [String(c.id), JSON.stringify({ status: 'closed', name: c.name, term: c.academic_term })]
      );
    }

    return { openedCount: opened.length, closedCount: closed.length };
  });
}

let schedulerTimer = null;

export function startCycleScheduler(intervalMs = 60000) {
  if (schedulerTimer) return schedulerTimer;
  const runTick = async () => {
    try {
      await syncCycleWindows();
      await expireOffersAndPromoteWaitlist();
    } catch (err) {
      console.error('Scheduler sync failed:', err.message);
    }
  };
  runTick();
  schedulerTimer = setInterval(runTick, intervalMs);
  return schedulerTimer;
}

export function stopCycleScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
