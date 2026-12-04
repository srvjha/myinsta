import type { MediaSnapshot } from '@/lib/db/schema';

export const DERIVED_METRICS = [
  'sends_per_reach',
  'engagement_by_reach',
  'saves_per_reach',
  'replay_ratio',
  'watch_through_rate',
  'skip_rate',
] as const;

export type DerivedMetric = (typeof DERIVED_METRICS)[number];

export const METRIC_LABELS: Record<DerivedMetric | string, string> = {
  sends_per_reach: 'Sends / Reach',
  engagement_by_reach: 'Engagement / Reach',
  saves_per_reach: 'Saves / Reach',
  replay_ratio: 'Replay Ratio',
  watch_through_rate: 'Watch-Through Rate',
  skip_rate: 'Skip Rate',
  profile_visit_rate: 'Profile Visit Rate',
  velocity_ratio: 'Velocity Ratio (24h / 1h)',
};

/** Whether a higher number is better. Skip rate is the lone inversion. */
export const METRIC_DIRECTION: Record<string, 'up' | 'down'> = {
  sends_per_reach: 'up',
  engagement_by_reach: 'up',
  saves_per_reach: 'up',
  replay_ratio: 'up',
  watch_through_rate: 'up',
  skip_rate: 'down',
  profile_visit_rate: 'up',
  velocity_ratio: 'up',
};

export const METRIC_FORMAT: Record<string, 'percent' | 'ratio'> = {
  sends_per_reach: 'percent',
  engagement_by_reach: 'percent',
  saves_per_reach: 'percent',
  replay_ratio: 'ratio',
  watch_through_rate: 'percent',
  skip_rate: 'percent',
  profile_visit_rate: 'percent',
  velocity_ratio: 'ratio',
};

function num(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function ratio(numerator: number | null, denominator: number | null): number | null {
  if (numerator === null || denominator === null || denominator === 0) return null;
  return numerator / denominator;
}

export type SnapshotLike = Pick<
  MediaSnapshot,
  | 'views'
  | 'reach'
  | 'likes'
  | 'comments'
  | 'shares'
  | 'saved'
  | 'reposts'
  | 'totalInteractions'
  | 'skipRate'
  | 'avgWatchTimeS'
  | 'totalWatchTimeS'
>;

export type Derived = {
  sends_per_reach: number | null;
  engagement_by_reach: number | null;
  saves_per_reach: number | null;
  replay_ratio: number | null;
  watch_through_rate: number | null;
  skip_rate: number | null;
};

/**
 * Section 6 of the brief. The numbers the Instagram app does not show.
 * `total_interactions` is reconstructed from parts when the API omits it,
 * because a null there would silently void the engagement rate.
 */
export function deriveMetrics(
  snapshot: SnapshotLike | null | undefined,
  durationSeconds: string | number | null | undefined,
): Derived {
  if (!snapshot) {
    return {
      sends_per_reach: null,
      engagement_by_reach: null,
      saves_per_reach: null,
      replay_ratio: null,
      watch_through_rate: null,
      skip_rate: null,
    };
  }

  const reach = num(snapshot.reach);
  const views = num(snapshot.views);
  const shares = num(snapshot.shares);
  const saved = num(snapshot.saved);
  const duration = num(durationSeconds);
  const avgWatch = num(snapshot.avgWatchTimeS);

  const interactions =
    num(snapshot.totalInteractions) ??
    sumOrNull([num(snapshot.likes), num(snapshot.comments), shares, saved, num(snapshot.reposts)]);

  return {
    sends_per_reach: ratio(shares, reach),
    engagement_by_reach: ratio(interactions, reach),
    saves_per_reach: ratio(saved, reach),
    replay_ratio: ratio(views, reach),
    watch_through_rate: ratio(avgWatch, duration),
    skip_rate: num(snapshot.skipRate),
  };
}

function sumOrNull(parts: (number | null)[]): number | null {
  const present = parts.filter((p): p is number => p !== null);
  return present.length === 0 ? null : present.reduce((a, b) => a + b, 0);
}

/** Views at fixed checkpoints. Predicts whether distribution will expand. */
export type VelocityPoint = { hours: number; views: number | null };

export const VELOCITY_CHECKPOINTS = [1, 6, 24, 72] as const;

export function velocityAt(
  snapshots: { hoursSincePost: string | number; views: number | null }[],
  checkpointHours: number,
): number | null {
  // The last snapshot at or before the checkpoint, so early posts read null
  // instead of borrowing a later, larger number.
  let best: { hours: number; views: number | null } | null = null;
  for (const s of snapshots) {
    const hours = num(s.hoursSincePost);
    if (hours === null || hours > checkpointHours) continue;
    if (!best || hours > best.hours) best = { hours, views: s.views };
  }
  return best?.views ?? null;
}

export function velocityCurve(
  snapshots: { hoursSincePost: string | number; views: number | null }[],
): VelocityPoint[] {
  return VELOCITY_CHECKPOINTS.map((h) => ({ hours: h, views: velocityAt(snapshots, h) }));
}

export function velocityRatio(
  snapshots: { hoursSincePost: string | number; views: number | null }[],
): number | null {
  const v1 = velocityAt(snapshots, 1);
  const v24 = velocityAt(snapshots, 24);
  return ratio(v24, v1);
}

/** Duration cohort, so a 25s reel is never benchmarked against a 55s one. */
export function durationBucket(durationSeconds: string | number | null | undefined): string {
  const d = num(durationSeconds);
  if (d === null) return 'unknown';
  if (d < 30) return 'short';
  if (d <= 45) return 'mid';
  return 'long';
}

export function formatMetric(metric: string, value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  if (METRIC_FORMAT[metric] === 'percent') return `${(value * 100).toFixed(2)}%`;
  return value.toFixed(2);
}

export { num as toNumber, ratio as safeRatio };
