import { sql as raw } from 'drizzle-orm';
import { isAuthenticated, unauthorized } from '@/lib/auth';
import { db } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * A fingerprint of "has anything changed": the newest write across the
 * tables the dashboard shows. The open page polls this every few seconds and
 * re-renders only when it moves, so the dashboard stays current without a
 * reload and without re-running every page query on a timer. Each subquery
 * is a max over an indexed or small table.
 */
export async function GET() {
  if (!(await isAuthenticated())) return unauthorized();

  const rows = await db.execute<{ version: string | null }>(raw`
    select concat_ws('|',
      (select max(received_at) from ig_webhook_events),
      (select max(processed_at) from ig_webhook_events),
      (select max(id) from dm_sends),
      (select max(captured_at) from media_snapshots),
      (select max(captured_at) from account_snapshots),
      (select max(updated_at) from scheduled_posts),
      (select max(updated_at) from dm_automations),
      (select max(finished_at) from ingest_runs),
      (select max(updated_at) from settings)
    ) as version
  `);

  return Response.json(
    { version: rows[0]?.version ?? '' },
    { headers: { 'cache-control': 'no-store' } },
  );
}
