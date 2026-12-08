import { desc, eq, sql as raw } from 'drizzle-orm';
import { db } from '@/lib/db';
import {
  accountSnapshots,
  followerDemographics,
  ingestRuns,
  media,
  mediaSnapshots,
} from '@/lib/db/schema';
import { setSetting } from '@/lib/settings';
import { recomputeBaselines } from '@/lib/metrics/medians';
import {
  ACCOUNT_METRICS,
  DEMOGRAPHIC_BREAKDOWNS,
  FEED_METRICS,
  REEL_METRICS,
  type AccountVariant,
  type InsightEntry,
  type MediaNode,
  fetchAccountInsights,
  fetchFollowerCount,
  fetchFollowerDemographics,
  fetchMediaInsights,
  fetchMediaPage,
  getRateUsage,
  msToSeconds,
  normaliseRate,
  readInsight,
} from './client';
import { getAccountMetricsByVariant, getSupportedMetrics } from './capabilities';
import { readVideoDuration } from './duration';
import { requireToken } from './token';

const HOUR = 3_600_000;

/**
 * Adaptive snapshot cadence. Hourly polling of everything wastes rate limit
 * and stores noise, so the interval widens as a post ages.
 */
export function snapshotIntervalHours(hoursSincePost: number): number {
  if (hoursSincePost < 6) return 1;
  if (hoursSincePost < 72) return 6;
  if (hoursSincePost < 24 * 14) return 24;
  return 24 * 7;
}

export function isSnapshotDue(
  publishedAt: Date,
  lastCapturedAt: Date | null,
  now = new Date(),
  /**
   * Replaces the adaptive interval. A manual refresh uses a few minutes:
   * the batched list has already been fetched, so writing those rows costs
   * no extra API calls — but a zero interval would write a near-duplicate
   * row per click and bury the velocity curve in noise.
   */
  overrideIntervalHours?: number,
): boolean {
  const hoursSincePost = (now.getTime() - publishedAt.getTime()) / HOUR;
  if (hoursSincePost < 0) return false;
  if (!lastCapturedAt) return true;
  const sinceLast = (now.getTime() - lastCapturedAt.getTime()) / HOUR;
  const interval = overrideIntervalHours ?? snapshotIntervalHours(hoursSincePost);
  // 0.9 tolerance so an hourly cron that drifts by a minute still fires.
  return sinceLast >= interval * 0.9;
}

type IngestError = { stage: string; mediaId?: string; message: string };

export type IngestResult = {
  runId: number;
  mediaConsidered: number;
  mediaSnapshotted: number;
  durationsRead: number;
  accountSnapshotted: boolean;
  nullMetricCount: number;
  errors: IngestError[];
  ok: boolean;
  rate: ReturnType<typeof getRateUsage>;
};

function toDate(value: string | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Comparable form of a snapshot's batched counts, for change detection. */
function countsKey(c: {
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saved: number | null;
  reposts: number | null;
  totalInteractions: number | null;
}): string {
  return [c.views, c.reach, c.likes, c.comments, c.shares, c.saved, c.reposts, c.totalInteractions]
    .map((v) => v ?? '')
    .join('|');
}

/** Reel-only metrics never come back from the batched media list call. */
const REEL_ONLY = ['reels_skip_rate', 'ig_reels_avg_watch_time', 'ig_reels_video_view_total_time'];

export async function runIngest(
  opts: {
    trigger?: string;
    force?: boolean;
    now?: Date;
    /**
     * Skip the per-post reel-insight calls and the duration reads, leaving
     * the batched media list and the account snapshot. Roughly 9 calls
     * instead of 30-odd, which is what a manual refresh should cost.
     */
    light?: boolean;
    /** Snapshot anything older than this, instead of the adaptive cadence. */
    minIntervalHours?: number;
    /**
     * The scheduled live refresh. Posts still get their adaptive checkpoints,
     * and in between a post is written only when its numbers moved since its
     * last row, so a 5-minute tick keeps the dashboard current without
     * storing 98 identical rows each time. The account is checked at most
     * hourly and written only when something changed.
     */
    live?: boolean;
  } = {},
): Promise<IngestResult> {
  const now = opts.now ?? new Date();
  const errors: IngestError[] = [];
  let nullMetricCount = 0;
  let mediaSnapshotted = 0;
  let accountSnapshotted = false;

  const [run] = await db
    .insert(ingestRuns)
    .values({ startedAt: now, trigger: opts.trigger ?? 'manual' })
    .returning({ id: ingestRuns.id });

  const token = await requireToken();

  /* ---------------- 1. Media list, batched ---------------- */
  // Probed list when available, otherwise the full documented set — the
  // per-metric degradation below handles anything the API refuses.
  const batchMetrics = (await getSupportedMetrics('media:FEED')) ?? [...FEED_METRICS];

  const nodes: MediaNode[] = [];
  let after: string | undefined;
  for (let page = 0; page < 5; page += 1) {
    try {
      const res = await fetchMediaPage(token.igUserId, token.accessToken, {
        limit: 50,
        after,
        insightMetrics: batchMetrics,
      });
      nodes.push(...(res.data ?? []));
      after = res.paging?.cursors?.after;
      if (!after || !res.paging?.next) break;
    } catch (e) {
      errors.push({ stage: 'media-list', message: e instanceof Error ? e.message : String(e) });
      break;
    }
  }

  /* ---------------- 2. Upsert canonical rows ---------------- */
  // Which posts already have a duration, so it is read at most once each.
  const existing = await db
    .select({ id: media.id, durationSeconds: media.durationSeconds })
    .from(media);
  const hasDuration = new Set(
    existing.filter((r) => r.durationSeconds !== null).map((r) => r.id),
  );
  let durationsRead = 0;

  for (const node of nodes) {
    const publishedAt = toDate(node.timestamp);
    if (!publishedAt) {
      errors.push({ stage: 'media-upsert', mediaId: node.id, message: 'missing timestamp' });
      continue;
    }

    // media_url is signed and short-lived, so the duration has to be read now.
    // Only videos have one; images and carousels would be probed every run.
    let durationSeconds: string | null = null;
    if (
      !opts.light &&
      node.media_type === 'VIDEO' &&
      !hasDuration.has(node.id) &&
      node.media_url
    ) {
      const result = await readVideoDuration(node.media_url);
      if (result.seconds !== null) {
        durationSeconds = String(result.seconds);
        durationsRead += 1;
      } else if (result.error) {
        errors.push({ stage: 'duration', mediaId: node.id, message: result.error });
      }
    }

    await db
      .insert(media)
      .values({
        id: node.id,
        ...(durationSeconds ? { durationSeconds } : {}),
        mediaType: node.media_type ?? null,
        mediaProductType: node.media_product_type ?? null,
        caption: node.caption ?? null,
        permalink: node.permalink ?? null,
        thumbnailUrl: node.thumbnail_url ?? node.media_url ?? null,
        publishedAt,
      })
      .onConflictDoUpdate({
        target: media.id,
        set: {
          caption: node.caption ?? null,
          permalink: node.permalink ?? null,
          thumbnailUrl: node.thumbnail_url ?? node.media_url ?? null,
          mediaType: node.media_type ?? null,
          mediaProductType: node.media_product_type ?? null,
          // Never overwrite a hand-corrected duration with a null.
          ...(durationSeconds ? { durationSeconds } : {}),
        },
      });
  }

  /* ---------------- 3. Adaptive snapshots ---------------- */
  const lastCaptured = await db
    .select({
      mediaId: mediaSnapshots.mediaId,
      last: raw<string>`max(${mediaSnapshots.capturedAt})`.as('last'),
      // Rows that carry reel-only numbers, i.e. written by a full run.
      lastFull: raw<string | null>`max(${mediaSnapshots.capturedAt}) filter (where
        ${mediaSnapshots.skipRate} is not null
        or ${mediaSnapshots.avgWatchTimeS} is not null
        or ${mediaSnapshots.totalWatchTimeS} is not null)`.as('last_full'),
    })
    .from(mediaSnapshots)
    .groupBy(mediaSnapshots.mediaId);

  const lastByMedia = new Map(lastCaptured.map((r) => [r.mediaId, toDate(r.last)]));
  const lastFullByMedia = new Map(
    lastCaptured.map((r) => [r.mediaId, toDate(r.lastFull ?? undefined)]),
  );
  // The live tick compares against each post's newest row and writes only
  // what moved.
  const latestValues = new Map<string, string>();
  if (opts.live) {
    const latest = await db
      .selectDistinctOn([mediaSnapshots.mediaId], {
        mediaId: mediaSnapshots.mediaId,
        views: mediaSnapshots.views,
        reach: mediaSnapshots.reach,
        likes: mediaSnapshots.likes,
        comments: mediaSnapshots.comments,
        shares: mediaSnapshots.shares,
        saved: mediaSnapshots.saved,
        reposts: mediaSnapshots.reposts,
        totalInteractions: mediaSnapshots.totalInteractions,
      })
      .from(mediaSnapshots)
      .orderBy(mediaSnapshots.mediaId, desc(mediaSnapshots.capturedAt));
    for (const { mediaId, ...counts } of latest) if (mediaId) latestValues.set(mediaId, countsKey(counts));
  }

  const reelMetrics = (await getSupportedMetrics('media:REELS')) ?? [...REEL_METRICS];
  const reelOnlySupported = reelMetrics.filter((m) => REEL_ONLY.includes(m));

  for (const node of nodes) {
    const publishedAt = toDate(node.timestamp);
    if (!publishedAt) continue;
    const isReel = node.media_product_type === 'REELS';
    // Light runs land every few minutes without reel-only numbers. Timed off
    // them, a full run would always find the reel "just captured" and skip it.
    const fullReel = !opts.light && isReel && reelOnlySupported.length > 0;
    // A reel Meta never returns reel-only numbers for has no full row; it
    // falls back to any snapshot so it is not re-requested every run.
    const lastAt =
      (fullReel ? lastFullByMedia.get(node.id) : null) ?? lastByMedia.get(node.id) ?? null;
    const due = opts.force || isSnapshotDue(publishedAt, lastAt, now, opts.minIntervalHours);
    // Between checkpoints the live tick still writes a post whose numbers moved.
    if (!due && !opts.live) continue;

    const batch = node.insights?.data;

    let skipRate: number | null = null;
    let avgWatchMs: number | null = null;
    let totalWatchMs: number | null = null;

    if (fullReel) {
      const res = await fetchMediaInsights(node.id, reelOnlySupported, token.accessToken);
      if (res.error) {
        // Degrade: store nulls for this metric group and keep going.
        errors.push({ stage: 'reel-insights', mediaId: node.id, message: res.error });
      }
      const entries = res.data?.data;
      skipRate = readInsight(entries, 'reels_skip_rate');
      avgWatchMs = readInsight(entries, 'ig_reels_avg_watch_time');
      totalWatchMs = readInsight(entries, 'ig_reels_video_view_total_time');
    }

    const hoursSincePost = (now.getTime() - publishedAt.getTime()) / HOUR;
    const values = {
      mediaId: node.id,
      capturedAt: now,
      hoursSincePost: hoursSincePost.toFixed(3),
      views: readInsight(batch, 'views'),
      reach: readInsight(batch, 'reach'),
      likes: node.like_count ?? readInsight(batch, 'likes'),
      comments: node.comments_count ?? readInsight(batch, 'comments'),
      shares: readInsight(batch, 'shares'),
      saved: readInsight(batch, 'saved'),
      reposts: readInsight(batch, 'reposts'),
      totalInteractions: readInsight(batch, 'total_interactions'),
      // Stored as a 0..1 fraction regardless of what the API returned.
      skipRate: (() => {
        const rate = normaliseRate(skipRate);
        return rate === null ? null : String(rate);
      })(),
      // Milliseconds in, seconds out. Do not remove this conversion.
      avgWatchTimeS: (() => {
        const s = msToSeconds(avgWatchMs);
        return s === null ? null : String(s);
      })(),
      totalWatchTimeS: (() => {
        const s = msToSeconds(totalWatchMs);
        return s === null ? null : String(s);
      })(),
    };

    nullMetricCount += Object.entries(values).filter(
      ([k, v]) => v === null && !['skipRate', 'avgWatchTimeS', 'totalWatchTimeS'].includes(k),
    ).length;

    if (!due && latestValues.get(node.id) === countsKey(values)) continue;

    try {
      // A light run has no reel-only numbers, and writing nulls over a good
      // snapshot would destroy the series it exists to build.
      const row = opts.light
        ? { ...values, skipRate: null, avgWatchTimeS: null, totalWatchTimeS: null }
        : values;
      await db.insert(mediaSnapshots).values(row).onConflictDoNothing();
      mediaSnapshotted += 1;
    } catch (e) {
      errors.push({
        stage: 'snapshot-insert',
        mediaId: node.id,
        message: e instanceof Error ? e.message : String(e),
      });
    }
  }

  /* ---------------- 4. Account snapshot, once a day ---------------- */
  const [latestAccount] = await db
    .select()
    .from(accountSnapshots)
    .orderBy(desc(accountSnapshots.capturedAt))
    .limit(1);

  // Hourly on the live tick: follower count is the number people watch.
  const accountGapHours = opts.live ? 1 : (opts.minIntervalHours ?? 23);
  const accountDue =
    opts.force ||
    !latestAccount ||
    now.getTime() - new Date(latestAccount.capturedAt).getTime() >= accountGapHours * HOUR;

  if (accountDue) {
    // One day. A two-day window summed two days into total_value metrics and
    // returned two period=day values, of which the older was being read.
    const since = Math.floor((now.getTime() - 24 * HOUR) / 1000);
    const until = Math.floor(now.getTime() / 1000);

    // Account metrics split across two request shapes and Meta silently omits
    // anything asked for with the wrong one, so each group is fetched with the
    // shape the probe recorded for it.
    const byVariant = await getAccountMetricsByVariant();
    const groups: [AccountVariant, string[]][] =
      byVariant.size > 0
        ? [...byVariant.entries()]
        : [
            ['total_value', [...ACCOUNT_METRICS]],
            ['period_day', [...ACCOUNT_METRICS]],
          ];

    const entries: InsightEntry[] = [];
    for (const [variant, metrics] of groups) {
      if (metrics.length === 0) continue;
      const res = await fetchAccountInsights(token.igUserId, metrics, token.accessToken, {
        since,
        until,
        variant,
      });
      if (res.error) {
        errors.push({ stage: `account-insights:${variant}`, message: res.error });
        continue;
      }
      entries.push(...(res.data?.data ?? []));
    }

    const profile = await fetchFollowerCount(token.igUserId, token.accessToken);
    if (profile.error) errors.push({ stage: 'profile', message: profile.error });

    // Keep the handle and avatar fresh. The picture URL is signed and short
    // lived, so what is stored is the pointer; /api/profile/avatar caches the
    // bytes on first use.
    if (profile.data?.username) {
      await setSetting('profile', {
        username: profile.data.username,
        name: profile.data.name ?? null,
        pictureUrl: profile.data.profile_picture_url ?? null,
        mediaCount: profile.data.media_count ?? null,
        updatedAt: new Date().toISOString(),
      }).catch(() => {});
    }

    const account = {
      followerCount: profile.data?.followers_count ?? null,
      reach: readInsight(entries, 'reach'),
      views: readInsight(entries, 'views'),
      accountsEngaged: readInsight(entries, 'accounts_engaged'),
      totalInteractions: readInsight(entries, 'total_interactions'),
      profileLinksTaps: readInsight(entries, 'profile_links_taps'),
    };
    // The live tick keeps the series sparse: an unchanged hour adds no row.
    const unchanged =
      opts.live &&
      latestAccount &&
      (Object.keys(account) as (keyof typeof account)[]).every(
        (k) => (latestAccount[k] ?? null) === account[k],
      );

    if (!unchanged) {
      try {
        await db
          .insert(accountSnapshots)
          .values({ capturedAt: now, ...account })
          .onConflictDoNothing();
        accountSnapshotted = true;
      } catch (e) {
        errors.push({
          stage: 'account-snapshot',
          message: e instanceof Error ? e.message : String(e),
        });
      }
    }

    // Demographics need >= 100 followers. Fail soft if the account dips below.
    // They move slowly, so only the full run reads them.
    for (const dimension of opts.light ? [] : DEMOGRAPHIC_BREAKDOWNS) {
      const res = await fetchFollowerDemographics(token.igUserId, dimension, token.accessToken);
      if (res.error || !res.data?.data?.length) {
        if (res.error) errors.push({ stage: `demographics:${dimension}`, message: res.error });
        continue;
      }
      await db
        .insert(followerDemographics)
        .values({ capturedAt: now, dimension, breakdown: res.data.data[0] })
        .onConflictDoNothing();
    }
  }

  /* ---------------- 5. Derived layer refresh ---------------- */
  try {
    await recomputeBaselines();
  } catch (e) {
    errors.push({ stage: 'baselines', message: e instanceof Error ? e.message : String(e) });
  }

  const ok = errors.filter((e) => e.stage === 'media-list').length === 0;
  await db
    .update(ingestRuns)
    .set({
      finishedAt: new Date(),
      mediaConsidered: nodes.length,
      mediaSnapshotted,
      accountSnapshotted,
      nullMetricCount,
      errors: errors.length ? errors : null,
      ok,
    })
    .where(eq(ingestRuns.id, run.id));

  return {
    rate: getRateUsage(),
    runId: run.id,
    mediaConsidered: nodes.length,
    mediaSnapshotted,
    durationsRead,
    accountSnapshotted,
    nullMetricCount,
    errors,
    ok,
  };
}
