import { desc } from 'drizzle-orm';
import { db } from '@/lib/db';
import { ingestRuns } from '@/lib/db/schema';
import { isAuthenticated, unauthorized } from '@/lib/auth';
import { runIngest } from '@/lib/ig/ingest';
import { getRateUsage } from '@/lib/ig/client';

export const runtime = 'nodejs';
export const maxDuration = 300;

/**
 * Manual refresh, for when you want the numbers now rather than at the top of
 * the hour.
 *
 * Throttled, because the interesting failure here is not one expensive call
 * but sixty cheap ones: Instagram allows roughly 200 calls an hour, and a
 * full refresh costs about 30. Six impatient clicks would exhaust the budget
 * and take the scheduled ingest down with it.
 */
const MIN_GAP_MS = 60_000;

export async function POST(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();

  const full = new URL(req.url).searchParams.get('full') === '1';

  const [last] = await db
    .select({ startedAt: ingestRuns.startedAt, trigger: ingestRuns.trigger })
    .from(ingestRuns)
    .orderBy(desc(ingestRuns.startedAt))
    .limit(1);

  if (last?.startedAt && last.trigger === 'manual') {
    const waited = Date.now() - new Date(last.startedAt).getTime();
    if (waited < MIN_GAP_MS) {
      return Response.json(
        {
          error: `Just refreshed. Try again in ${Math.ceil((MIN_GAP_MS - waited) / 1000)}s.`,
          rate: getRateUsage(),
        },
        { status: 429 },
      );
    }
  }

  const rate = getRateUsage();
  // A full refresh costs roughly 30 calls; refuse rather than get cut off
  // mid-run and leave a half-written snapshot.
  if (rate.remaining < (full ? 40 : 15)) {
    return Response.json(
      {
        error: `Only ${rate.remaining} API calls left this hour. Waiting protects the scheduled ingest.`,
        rate,
      },
      { status: 429 },
    );
  }

  try {
    const result = await runIngest({
      trigger: 'manual',
      force: full,
      light: !full,
      // Five minutes: the batched data is already in hand so these rows are
      // free, but a click-per-second would bury the velocity curve in noise.
      minIntervalHours: full ? undefined : 5 / 60,
    });
    return Response.json({ ...result }, { status: result.ok ? 200 : 207 });
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : String(e), rate: getRateUsage() },
      { status: 500 },
    );
  }
}
