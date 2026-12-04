import { desc, eq, isNotNull, or } from 'drizzle-orm';
import { db } from '@/lib/db';
import {
  experimentTags,
  media,
  mediaSnapshots,
  metricBaselines,
  type MetricBaseline,
} from '@/lib/db/schema';
import { DERIVED_METRICS, deriveMetrics, durationBucket, type Derived } from './derive';

/**
 * Never benchmark against published industry numbers — Instagram publishes
 * none, and third-party figures come from other niches. Benchmark against
 * the median of this account's last N comparable posts instead.
 */
export const ROLLING_WINDOW = 20;
export const MIN_COHORT_SIZE = 5;

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export type PostWithMetrics = {
  mediaId: string;
  mediaProductType: string | null;
  topicCluster: string | null;
  durationBucket: string;
  publishedAt: Date;
  derived: Derived;
};

/**
 * One row per media, carrying its most recent snapshot. DISTINCT ON does this
 * in a single pass; a max(captured_at) CTE joined back onto the same table
 * produces an ambiguous column reference and costs an extra scan.
 */
export function latestSnapshotPerMedia() {
  return db
    .selectDistinctOn([mediaSnapshots.mediaId])
    .from(mediaSnapshots)
    .orderBy(mediaSnapshots.mediaId, desc(mediaSnapshots.capturedAt))
    .as('latest_snapshot');
}

/**
 * The most recent snapshot that actually measured the reel-only metrics.
 *
 * A light refresh writes a new snapshot without skip rate or watch time,
 * because fetching those costs a call per post. That row is legitimately the
 * newest, so a naive "latest snapshot" read makes those metrics disappear
 * the moment anyone presses Refresh. Reading the last MEASURED value instead
 * is the honest answer: it is the most recent measurement there is.
 */
export function latestReelMetricsPerMedia() {
  return db
    .selectDistinctOn([mediaSnapshots.mediaId], {
      mediaId: mediaSnapshots.mediaId,
      skipRate: mediaSnapshots.skipRate,
      avgWatchTimeS: mediaSnapshots.avgWatchTimeS,
      totalWatchTimeS: mediaSnapshots.totalWatchTimeS,
      measuredAt: mediaSnapshots.capturedAt,
    })
    .from(mediaSnapshots)
    // Either one counts as a measurement: skip rate can be missing on a reel
    // whose watch time came back fine.
    .where(or(isNotNull(mediaSnapshots.skipRate), isNotNull(mediaSnapshots.avgWatchTimeS)))
    .orderBy(mediaSnapshots.mediaId, desc(mediaSnapshots.capturedAt))
    .as('latest_reel');
}

type ReelFields = {
  skipRate: string | null;
  avgWatchTimeS: string | null;
  totalWatchTimeS: string | null;
};

/**
 * The newest snapshot, with each reel-only field taken from the newest
 * snapshot that measured it. The in-memory twin of latestReelMetricsPerMedia,
 * for callers that already hold a post's series (oldest first).
 */
export function withLatestReelMetrics<T extends ReelFields>(snapshots: T[]): T | null {
  const latest = snapshots.at(-1);
  if (!latest) return null;
  const lastOf = <K extends keyof ReelFields>(key: K) =>
    snapshots.findLast((s) => s[key] !== null)?.[key] ?? null;
  return {
    ...latest,
    skipRate: lastOf('skipRate'),
    avgWatchTimeS: lastOf('avgWatchTimeS'),
    totalWatchTimeS: lastOf('totalWatchTimeS'),
  };
}

type LatestSnapshot = ReturnType<typeof latestSnapshotPerMedia>;
type LatestReel = ReturnType<typeof latestReelMetricsPerMedia>;

/**
 * Drizzle will not spread a subquery into a single select field, so the
 * snapshot columns are named once here and reused by both read models.
 */
export function latestSnapshotColumns(latest: LatestSnapshot, reel?: LatestReel) {
  return {
    capturedAt: latest.capturedAt,
    views: latest.views,
    reach: latest.reach,
    likes: latest.likes,
    comments: latest.comments,
    shares: latest.shares,
    saved: latest.saved,
    reposts: latest.reposts,
    totalInteractions: latest.totalInteractions,
    // Counters come from the newest snapshot; the reel-only metrics come
    // from the newest one that measured them.
    skipRate: reel ? reel.skipRate : latest.skipRate,
    avgWatchTimeS: reel ? reel.avgWatchTimeS : latest.avgWatchTimeS,
    totalWatchTimeS: reel ? reel.totalWatchTimeS : latest.totalWatchTimeS,
  };
}

/** Latest snapshot per media, joined with tags. The read model for everything. */
export async function loadPostsWithMetrics(limit = 200): Promise<PostWithMetrics[]> {
  const latest = latestSnapshotPerMedia();
  const reel = latestReelMetricsPerMedia();

  const rows = await db
    .select({
      mediaId: media.id,
      mediaProductType: media.mediaProductType,
      durationSeconds: media.durationSeconds,
      publishedAt: media.publishedAt,
      topicCluster: experimentTags.topicCluster,
      ...latestSnapshotColumns(latest, reel),
    })
    .from(media)
    .innerJoin(latest, eq(latest.mediaId, media.id))
    .leftJoin(reel, eq(reel.mediaId, media.id))
    .leftJoin(experimentTags, eq(experimentTags.mediaId, media.id))
    .orderBy(desc(media.publishedAt))
    .limit(limit);

  return rows.map((r) => ({
    mediaId: r.mediaId,
    mediaProductType: r.mediaProductType,
    topicCluster: r.topicCluster,
    durationBucket: durationBucket(r.durationSeconds),
    publishedAt: new Date(r.publishedAt),
    derived: deriveMetrics(r, r.durationSeconds),
  }));
}

export function cohortKey(topicCluster: string | null, bucket: string) {
  return `${topicCluster ?? 'untagged'}::${bucket}`;
}

/**
 * Recompute and persist rolling medians so page reads stay cheap. Cohorts
 * below MIN_COHORT_SIZE are still written, with their sample size attached,
 * so the UI can show "median of 3 posts" rather than pretending to a norm.
 */
export async function recomputeBaselines(): Promise<number> {
  const posts = await loadPostsWithMetrics(ROLLING_WINDOW * 6);
  const groups = new Map<string, PostWithMetrics[]>();

  const push = (cohort: string, bucket: string, post: PostWithMetrics) => {
    const key = `${cohort}|${bucket}`;
    const list = groups.get(key) ?? [];
    if (list.length < ROLLING_WINDOW) list.push(post);
    groups.set(key, list);
  };

  // Posts arrive newest-first, so the window is genuinely rolling.
  for (const post of posts) {
    push('all', 'all', post);
    push('all', post.durationBucket, post);
    if (post.topicCluster) {
      push(post.topicCluster, 'all', post);
      push(post.topicCluster, post.durationBucket, post);
    }
  }

  const rows: (typeof metricBaselines.$inferInsert)[] = [];
  for (const [key, list] of groups) {
    const [cohort, bucket] = key.split('|');
    for (const metric of DERIVED_METRICS) {
      const values = list
        .map((p) => p.derived[metric])
        .filter((v): v is number => v !== null && Number.isFinite(v));
      rows.push({
        cohort,
        durationBucket: bucket,
        metric,
        median: toNumericString(median(values)),
        p25: toNumericString(percentile(values, 0.25)),
        p75: toNumericString(percentile(values, 0.75)),
        sampleSize: values.length,
        computedAt: new Date(),
      });
    }
  }

  for (const row of rows) {
    await db
      .insert(metricBaselines)
      .values(row)
      .onConflictDoUpdate({
        target: [metricBaselines.cohort, metricBaselines.durationBucket, metricBaselines.metric],
        set: {
          median: row.median,
          p25: row.p25,
          p75: row.p75,
          sampleSize: row.sampleSize,
          computedAt: row.computedAt,
        },
      });
  }

  return rows.length;
}

function toNumericString(value: number | null): string | null {
  return value === null ? null : String(value);
}

export type BaselineLookup = {
  get(metric: string, topicCluster: string | null, bucket: string): MetricBaseline | null;
  all(): MetricBaseline[];
};

/**
 * Most specific cohort first: cluster+duration, then cluster, then duration,
 * then the whole account. A cohort is only used if it has enough posts.
 */
export async function loadBaselines(): Promise<BaselineLookup> {
  const rows = await db.select().from(metricBaselines);
  const byKey = new Map(rows.map((r) => [`${r.cohort}|${r.durationBucket}|${r.metric}`, r]));

  return {
    get(metric, topicCluster, bucket) {
      const candidates = [
        topicCluster ? `${topicCluster}|${bucket}|${metric}` : null,
        topicCluster ? `${topicCluster}|all|${metric}` : null,
        `all|${bucket}|${metric}`,
        `all|all|${metric}`,
      ].filter((k): k is string => k !== null);

      for (const key of candidates) {
        const row = byKey.get(key);
        if (row && (row.sampleSize ?? 0) >= MIN_COHORT_SIZE && row.median !== null) return row;
      }
      // Fall back to the account-wide row even when thin, so the UI can
      // show the sample size and let the reader discount it.
      return byKey.get(`all|all|${metric}`) ?? null;
    },
    all: () => rows,
  };
}

export type Delta = {
  value: number | null;
  median: number | null;
  /** Fractional difference from the median, e.g. 0.25 = 25% above. */
  delta: number | null;
  sampleSize: number;
  /** 'strong' | 'good' | 'flat' | 'weak' | 'unknown', direction-aware. */
  band: 'strong' | 'good' | 'flat' | 'weak' | 'unknown';
};

export function computeDelta(
  metric: string,
  value: number | null,
  baseline: MetricBaseline | null,
  direction: 'up' | 'down',
): Delta {
  const medianValue = baseline?.median === null || baseline?.median === undefined
    ? null
    : Number(baseline.median);
  const sampleSize = baseline?.sampleSize ?? 0;

  if (value === null || medianValue === null || medianValue === 0) {
    return { value, median: medianValue, delta: null, sampleSize, band: 'unknown' };
  }

  const rawDelta = (value - medianValue) / Math.abs(medianValue);
  const signed = direction === 'up' ? rawDelta : -rawDelta;

  const band: Delta['band'] =
    signed >= 0.4 ? 'strong' : signed >= 0.1 ? 'good' : signed > -0.1 ? 'flat' : 'weak';

  return { value, median: medianValue, delta: rawDelta, sampleSize, band };
}
