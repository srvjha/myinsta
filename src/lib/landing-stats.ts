import 'server-only';
import { desc, not, like, sql as raw } from 'drizzle-orm';
import { db } from '@/lib/db';
import { accountSnapshots, media } from '@/lib/db/schema';
import { latestSnapshotPerMedia } from '@/lib/metrics/medians';

export type LandingStats = {
  posts: number;
  views: number | null;
  followers: number | null;
  bestSendsPerReach: number | null;
  medianSkipRate: number | null;
  /** False when nothing has been collected yet, so copy can stay honest. */
  hasData: boolean;
};

/**
 * Real numbers off the real account. A personal tool has no business
 * advertising "10k+ creators" — the only honest proof is its own data.
 */
export async function getLandingStats(): Promise<LandingStats> {
  const latest = latestSnapshotPerMedia();

  const [row] = await db
    .select({
      posts: raw<number>`count(*)::int`,
      views: raw<number | null>`sum(${latest.views})::int`,
      bestSends: raw<number | null>`max(${latest.shares}::numeric / nullif(${latest.reach}, 0))`,
      medianSkip: raw<number | null>`percentile_cont(0.5) within group (order by ${latest.skipRate}::numeric)`,
    })
    .from(media)
    .innerJoin(latest, raw`${latest.mediaId} = ${media.id}`)
    .where(not(like(media.id, 'seed-%')));

  const [account] = await db
    .select({ followers: accountSnapshots.followerCount })
    .from(accountSnapshots)
    .orderBy(desc(accountSnapshots.capturedAt))
    .limit(1);

  const posts = row?.posts ?? 0;
  return {
    posts,
    views: row?.views ?? null,
    followers: account?.followers ?? null,
    bestSendsPerReach: row?.bestSends === null || row?.bestSends === undefined ? null : Number(row.bestSends),
    medianSkipRate: row?.medianSkip === null || row?.medianSkip === undefined ? null : Number(row.medianSkip),
    hasData: posts > 0,
  };
}
