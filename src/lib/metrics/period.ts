import type { PostRow } from '@/lib/queries';
import { METRIC_DIRECTION } from './derive';

/**
 * "How is the account doing now, compared with before?"
 *
 * Equal-length windows, side by side: the last N days against the N days
 * before them. Post numbers are grouped by when a post went out, which is
 * what a creator means by "this month's posts". Account snapshots are too
 * sparse here to difference day by day, so followers are read from the
 * nearest snapshot on either side of the window edge and the label says
 * which dates were used.
 */

export const PERIOD_OPTIONS = [7, 30, 90] as const;
export type PeriodDays = (typeof PERIOD_OPTIONS)[number];

export type WindowStats = {
  start: Date;
  end: Date;
  posts: PostRow[];
  postCount: number;
  /** Median views per post. A median, so one viral post cannot flatter a quiet month. */
  typicalViews: number | null;
  totalViews: number | null;
  /** All interactions ÷ all reach for the window's posts. */
  engagementRate: number | null;
  /** DM shares ÷ reach — the number that brings in non-followers. */
  shareRate: number | null;
};

export type FollowerChange = {
  now: number | null;
  nowAt: Date | null;
  then: number | null;
  thenAt: Date | null;
  change: number | null;
  /** True when the "then" snapshot sits exactly at or before the window start. */
  exact: boolean;
};

export type PeriodComparison = {
  days: PeriodDays;
  current: WindowStats;
  previous: WindowStats;
  followers: FollowerChange;
  /** Posts in the current window still inside their first 48 hours. */
  stillCollecting: number;
};

const DAY = 86_400_000;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function sum(values: (number | null)[]): number | null {
  const present = values.filter((v): v is number => typeof v === 'number');
  return present.length === 0 ? null : present.reduce((a, b) => a + b, 0);
}

function interactionsOf(p: PostRow): number | null {
  if (p.raw.totalInteractions !== null) return p.raw.totalInteractions;
  return sum([p.raw.likes, p.raw.comments, p.raw.shares, p.raw.saved]);
}

function windowStats(posts: PostRow[], start: Date, end: Date): WindowStats {
  const inside = posts.filter(
    (p) => p.publishedAt.getTime() >= start.getTime() && p.publishedAt.getTime() < end.getTime(),
  );
  const reach = sum(inside.map((p) => p.raw.reach));
  const interactions = sum(inside.map(interactionsOf));
  const shares = sum(inside.map((p) => p.raw.shares));
  return {
    start,
    end,
    posts: inside,
    postCount: inside.length,
    typicalViews: median(inside.map((p) => p.raw.views).filter((v): v is number => v !== null)),
    totalViews: sum(inside.map((p) => p.raw.views)),
    engagementRate: reach && interactions !== null ? interactions / reach : null,
    shareRate: reach && shares !== null ? shares / reach : null,
  };
}

type Snapshot = { capturedAt: Date | string; followerCount: number | null };

function followerChange(series: Snapshot[], start: Date): FollowerChange {
  const withCount = series
    .filter((s) => s.followerCount !== null)
    .map((s) => ({ at: new Date(s.capturedAt), count: s.followerCount as number }))
    .sort((a, b) => a.at.getTime() - b.at.getTime());

  const latest = withCount.at(-1) ?? null;
  if (!latest) return { now: null, nowAt: null, then: null, thenAt: null, change: null, exact: false };

  // Prefer the last snapshot at or before the window start; otherwise the
  // first one inside it, and say so.
  const before = [...withCount].reverse().find((s) => s.at.getTime() <= start.getTime());
  const base = before ?? withCount[0];
  if (base === latest) {
    return { now: latest.count, nowAt: latest.at, then: null, thenAt: null, change: null, exact: false };
  }
  return {
    now: latest.count,
    nowAt: latest.at,
    then: base.count,
    thenAt: base.at,
    change: latest.count - base.count,
    exact: Boolean(before) && start.getTime() - base.at.getTime() < 2 * DAY,
  };
}

export function comparePeriods(
  posts: PostRow[],
  series: Snapshot[],
  days: PeriodDays,
  now = new Date(),
): PeriodComparison {
  const currentStart = new Date(now.getTime() - days * DAY);
  const previousStart = new Date(now.getTime() - 2 * days * DAY);
  const current = windowStats(posts, currentStart, new Date(now.getTime() + 1));
  return {
    days,
    current,
    previous: windowStats(posts, previousStart, currentStart),
    followers: followerChange(series, currentStart),
    stillCollecting: current.posts.filter((p) => now.getTime() - p.publishedAt.getTime() < 2 * DAY)
      .length,
  };
}

/* ------------------------------------------------------------------ *
 * Plain-language change
 * ------------------------------------------------------------------ */

export type Change = { text: string; tone: 'good' | 'bad' | 'flat' | 'none' };

/**
 * "Up 23% on the previous 30 days", never "+0.23 Δ". Small moves read as
 * "about the same" because a 4% swing on a handful of posts is noise.
 */
export function describeChange(
  now: number | null,
  then: number | null,
  opts: { kind: 'count' | 'ratio'; days: number; noun?: string },
): Change {
  const span = `the previous ${opts.days} days`;
  if (now === null || then === null) return { text: `Nothing to compare with in ${span}`, tone: 'none' };

  if (opts.kind === 'count') {
    const diff = now - then;
    if (diff === 0) return { text: `Same as ${span}`, tone: 'flat' };
    const noun = opts.noun ?? '';
    return {
      text: `${Math.abs(diff)} ${diff > 0 ? 'more' : 'fewer'}${noun ? ` ${noun}` : ''} than ${span}`,
      tone: diff > 0 ? 'good' : 'bad',
    };
  }

  if (then === 0) return { text: `Up from zero in ${span}`, tone: now > 0 ? 'good' : 'flat' };
  const rel = (now - then) / Math.abs(then);
  if (Math.abs(rel) < 0.05) return { text: `About the same as ${span}`, tone: 'flat' };
  const magnitude =
    rel >= 1 ? `${(now / then).toFixed(1)}×` : `${Math.round(Math.abs(rel) * 100)}%`;
  if (rel >= 1) return { text: `${magnitude} ${span}`, tone: 'good' };
  return { text: `${rel > 0 ? 'Up' : 'Down'} ${magnitude} on ${span}`, tone: rel > 0 ? 'good' : 'bad' };
}

/* ------------------------------------------------------------------ *
 * What worked, what did not — and why
 * ------------------------------------------------------------------ */

export type Spotlight = {
  post: PostRow;
  score: number;
  reasons: string[];
};

const SPOTLIGHT_METRICS = [
  'sends_per_reach',
  'engagement_by_reach',
  'saves_per_reach',
  'watch_through_rate',
  'skip_rate',
] as const;

const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`);

/** One sentence per metric, in the creator's words rather than the API's. */
function reasonFor(metric: string, signed: number, value: number | null, median: number | null): string {
  const better = signed > 0;
  const multiple = median && value && median > 0 ? value / median : null;
  const strength =
    multiple !== null && multiple >= 2
      ? `${multiple.toFixed(1)}× your usual`
      : `${Math.round(Math.abs(signed) * 100)}% ${better ? 'above' : 'below'} your usual`;

  switch (metric) {
    case 'views':
      return better ? `Views ${strength}` : `Views ${Math.round(Math.abs(signed) * 100)}% below your usual`;
    case 'sends_per_reach':
      return better ? `Shared in DMs ${strength}` : 'Rarely shared in DMs';
    case 'engagement_by_reach':
      return better ? `Likes, comments and saves ${strength}` : 'Fewer reactions than usual';
    case 'saves_per_reach':
      return better ? `Saved ${strength}` : 'Saved less than usual';
    case 'watch_through_rate':
      return better
        ? `Watched further than usual (${pct(value)} vs ${pct(median)})`
        : `People left early (${pct(value)} watched vs ${pct(median)} usual)`;
    case 'skip_rate':
      return better
        ? `Strong opening — only ${pct(value)} swiped away (usual ${pct(median)})`
        : `Weak opening — ${pct(value)} swiped away in the first seconds (usual ${pct(median)})`;
    default:
      return metric;
  }
}

/**
 * Scores each post by how far it sits from this account's own medians,
 * direction-aware and clamped so one freak metric cannot carry a post.
 * Views are compared against the median of the pool itself, since the
 * rolling baselines do not include raw views.
 */
export function spotlight(pool: PostRow[], now = new Date()): { top: Spotlight[]; weak: Spotlight[] } {
  const viewsMedian = median(pool.map((p) => p.raw.views).filter((v): v is number => v !== null));

  const scored: Spotlight[] = [];
  for (const post of pool) {
    const signals: { metric: string; signed: number; value: number | null; median: number | null }[] = [];

    if (viewsMedian && post.raw.views !== null) {
      const rel = (post.raw.views - viewsMedian) / viewsMedian;
      signals.push({ metric: 'views', signed: rel, value: post.raw.views, median: viewsMedian });
    }
    for (const metric of SPOTLIGHT_METRICS) {
      const d = post.deltas[metric];
      if (!d || d.delta === null) continue;
      const signed = (METRIC_DIRECTION[metric] ?? 'up') === 'up' ? d.delta : -d.delta;
      signals.push({ metric, signed, value: d.value, median: d.median });
    }
    if (signals.length === 0) continue;

    const score =
      signals.reduce((acc, s) => acc + Math.max(-1, Math.min(2, s.signed)), 0) / signals.length;

    const ordered = [...signals].sort((a, b) =>
      score >= 0 ? b.signed - a.signed : a.signed - b.signed,
    );
    const reasons = ordered
      .filter((s) => (score >= 0 ? s.signed >= 0.1 : s.signed <= -0.1))
      .slice(0, 2)
      .map((s) => reasonFor(s.metric, s.signed, s.value, s.median));

    scored.push({ post, score, reasons });
  }

  const top = scored
    .filter((s) => s.score > 0.05)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  const topIds = new Set(top.map((s) => s.post.id));
  // A post in its first two days has not finished being distributed, so it
  // cannot be called weak yet.
  const weak = scored
    .filter(
      (s) =>
        s.score < -0.05 &&
        !topIds.has(s.post.id) &&
        now.getTime() - s.post.publishedAt.getTime() >= 2 * DAY,
    )
    .sort((a, b) => a.score - b.score)
    .slice(0, 3);

  return { top, weak };
}
