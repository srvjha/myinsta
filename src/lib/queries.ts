import { and, asc, desc, eq, gte, isNull, sql as raw } from 'drizzle-orm';
import { db } from '@/lib/db';
import {
  accountSnapshots,
  experimentTags,
  ingestRuns,
  media,
  mediaSnapshots,
  retentionManual,
} from '@/lib/db/schema';
import { deriveMetrics, durationBucket, velocityCurve, velocityRatio } from '@/lib/metrics/derive';
import {
  computeDelta,
  latestReelMetricsPerMedia,
  latestSnapshotColumns,
  latestSnapshotPerMedia,
  loadBaselines,
} from '@/lib/metrics/medians';
import { METRIC_DIRECTION } from '@/lib/metrics/derive';
import { withLatestReelMetrics, type Delta } from '@/lib/metrics/medians';

export type PostRow = {
  id: string;
  publishedAt: Date;
  productType: string | null;
  mediaType: string | null;
  caption: string | null;
  permalink: string | null;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  durationBucket: string;
  tags: typeof experimentTags.$inferSelect | null;
  raw: {
    views: number | null;
    reach: number | null;
    likes: number | null;
    comments: number | null;
    shares: number | null;
    saved: number | null;
    totalInteractions: number | null;
    avgWatchTimeS: number | null;
  };
  deltas: Record<string, Delta>;
  velocityRatio: number | null;
  capturedAt: Date | null;
};

const DELTA_METRICS = [
  'sends_per_reach',
  'engagement_by_reach',
  'saves_per_reach',
  'replay_ratio',
  'watch_through_rate',
  'skip_rate',
] as const;

function n(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  const parsed = Number(v);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Latest snapshot per media, with every derived metric as a delta. */
export async function getPostRows(limit = 200): Promise<PostRow[]> {
  const latest = latestSnapshotPerMedia();
  const reel = latestReelMetricsPerMedia();

  const rows = await db
    .select({ media, tags: experimentTags, ...latestSnapshotColumns(latest, reel) })
    .from(media)
    .leftJoin(latest, eq(latest.mediaId, media.id))
    .leftJoin(reel, eq(reel.mediaId, media.id))
    .leftJoin(experimentTags, eq(experimentTags.mediaId, media.id))
    .orderBy(desc(media.publishedAt))
    .limit(limit);

  const baselines = await loadBaselines();

  const velocityRows = await db
    .select({
      mediaId: mediaSnapshots.mediaId,
      hoursSincePost: mediaSnapshots.hoursSincePost,
      views: mediaSnapshots.views,
    })
    .from(mediaSnapshots)
    .orderBy(asc(mediaSnapshots.capturedAt));

  const velocityByMedia = new Map<string, { hoursSincePost: string; views: number | null }[]>();
  for (const row of velocityRows) {
    if (!row.mediaId) continue;
    const list = velocityByMedia.get(row.mediaId) ?? [];
    list.push({ hoursSincePost: row.hoursSincePost, views: row.views });
    velocityByMedia.set(row.mediaId, list);
  }

  return rows.map((row) => {
    const derived = deriveMetrics(row, row.media.durationSeconds);
    const bucket = durationBucket(row.media.durationSeconds);
    const deltas: Record<string, Delta> = {};
    for (const metric of DELTA_METRICS) {
      deltas[metric] = computeDelta(
        metric,
        derived[metric],
        baselines.get(metric, row.tags?.topicCluster ?? null, bucket),
        METRIC_DIRECTION[metric] ?? 'up',
      );
    }

    return {
      id: row.media.id,
      publishedAt: new Date(row.media.publishedAt),
      productType: row.media.mediaProductType,
      mediaType: row.media.mediaType,
      caption: row.media.caption,
      permalink: row.media.permalink,
      thumbnailUrl: row.media.thumbnailUrl,
      durationSeconds: n(row.media.durationSeconds),
      durationBucket: bucket,
      tags: row.tags,
      raw: {
        views: row.views ?? null,
        reach: row.reach ?? null,
        likes: row.likes ?? null,
        comments: row.comments ?? null,
        shares: row.shares ?? null,
        saved: row.saved ?? null,
        totalInteractions: row.totalInteractions ?? null,
        avgWatchTimeS: n(row.avgWatchTimeS),
      },
      deltas,
      velocityRatio: velocityRatio(velocityByMedia.get(row.media.id) ?? []),
      capturedAt: row.capturedAt ? new Date(row.capturedAt) : null,
    };
  });
}

export async function getPostDetail(mediaId: string) {
  const [row] = await db
    .select({ media, tags: experimentTags, retention: retentionManual })
    .from(media)
    .leftJoin(experimentTags, eq(experimentTags.mediaId, media.id))
    .leftJoin(retentionManual, eq(retentionManual.mediaId, media.id))
    .where(eq(media.id, mediaId))
    .limit(1);

  if (!row) return null;

  const snapshots = await db
    .select()
    .from(mediaSnapshots)
    .where(eq(mediaSnapshots.mediaId, mediaId))
    .orderBy(asc(mediaSnapshots.capturedAt));

  // A light refresh writes the newest row with reel-only metrics null.
  const latest = withLatestReelMetrics(snapshots);
  const derived = deriveMetrics(latest, row.media.durationSeconds);
  const bucket = durationBucket(row.media.durationSeconds);
  const baselines = await loadBaselines();

  const deltas: Record<string, Delta> = {};
  for (const metric of DELTA_METRICS) {
    deltas[metric] = computeDelta(
      metric,
      derived[metric],
      baselines.get(metric, row.tags?.topicCluster ?? null, bucket),
      METRIC_DIRECTION[metric] ?? 'up',
    );
  }

  // Median velocity curve across the account, for the overlay.
  const allVelocity = await db
    .select({
      mediaId: mediaSnapshots.mediaId,
      hoursSincePost: mediaSnapshots.hoursSincePost,
      views: mediaSnapshots.views,
    })
    .from(mediaSnapshots);

  const byMedia = new Map<string, { hoursSincePost: string; views: number | null }[]>();
  for (const v of allVelocity) {
    if (!v.mediaId) continue;
    byMedia.set(v.mediaId, [
      ...(byMedia.get(v.mediaId) ?? []),
      { hoursSincePost: v.hoursSincePost, views: v.views },
    ]);
  }

  const curves = [...byMedia.values()].map((list) => velocityCurve(list));
  const medianCurve = [1, 6, 24, 72].map((hours, i) => {
    const values = curves
      .map((c) => c[i]?.views)
      .filter((v): v is number => v !== null && v !== undefined);
    values.sort((a, b) => a - b);
    const mid = Math.floor(values.length / 2);
    const medianValue =
      values.length === 0
        ? null
        : values.length % 2 === 0
          ? (values[mid - 1] + values[mid]) / 2
          : values[mid];
    return { hours, views: medianValue, sampleSize: values.length };
  });

  return {
    media: row.media,
    tags: row.tags,
    retention: row.retention,
    snapshots,
    derived,
    deltas,
    durationBucket: bucket,
    velocity: velocityCurve(
      snapshots.map((s) => ({ hoursSincePost: s.hoursSincePost, views: s.views })),
    ),
    velocityRatio: velocityRatio(
      snapshots.map((s) => ({ hoursSincePost: s.hoursSincePost, views: s.views })),
    ),
    medianVelocity: medianCurve,
    series: snapshots.map((s) => ({
      hours: Number(s.hoursSincePost),
      views: s.views,
      reach: s.reach,
      shares: s.shares,
      capturedAt: new Date(s.capturedAt).toISOString(),
    })),
  };
}

export async function getUntaggedCount(): Promise<number> {
  const [row] = await db
    .select({ count: raw<number>`count(*)::int` })
    .from(media)
    .leftJoin(experimentTags, eq(experimentTags.mediaId, media.id))
    .where(isNull(experimentTags.mediaId));
  return row?.count ?? 0;
}

export async function getAccountSeries(days = 90) {
  const since = new Date(Date.now() - days * 86_400_000);
  return db
    .select()
    .from(accountSnapshots)
    .where(gte(accountSnapshots.capturedAt, since))
    .orderBy(asc(accountSnapshots.capturedAt));
}

export async function getLastIngestRun() {
  const [row] = await db.select().from(ingestRuns).orderBy(desc(ingestRuns.startedAt)).limit(1);
  return row ?? null;
}

export async function getPostsNeedingVariableChanged() {
  return db
    .select({ mediaId: experimentTags.mediaId })
    .from(experimentTags)
    .where(and(isNull(experimentTags.variableChanged)));
}
