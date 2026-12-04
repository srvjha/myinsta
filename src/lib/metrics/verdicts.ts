/**
 * Plain-language readings. These thresholds are the only hard-coded numbers
 * in the app, and they are hook-quality heuristics rather than benchmarks —
 * everything comparative goes through the account's own rolling median.
 */
export type Verdict = {
  label: string;
  tone: 'good' | 'warn' | 'bad' | 'neutral';
  detail: string;
};

export function skipRateVerdict(skipRate: number | null): Verdict {
  if (skipRate === null) {
    return {
      label: 'No skip-rate data',
      tone: 'neutral',
      detail: 'The API did not return reels_skip_rate for this post.',
    };
  }
  const pct = `${(skipRate * 100).toFixed(1)}%`;
  if (skipRate < 0.3) {
    return { label: 'Healthy', tone: 'good', detail: `${pct} skipped. The first frame is holding.` };
  }
  if (skipRate <= 0.4) {
    return { label: 'Needs work', tone: 'warn', detail: `${pct} skipped. Tighten the first line.` };
  }
  return {
    label: 'First frame is failing',
    tone: 'bad',
    detail: `${pct} skipped. Rewrite the hook and change the opening visual.`,
  };
}

export function watchThroughVerdict(rate: number | null): Verdict {
  if (rate === null) {
    return {
      label: 'Needs duration',
      tone: 'neutral',
      detail: 'Enter the clip length on this post to compute watch-through rate.',
    };
  }
  const pct = `${(rate * 100).toFixed(0)}%`;
  if (rate >= 0.5) return { label: 'Above target', tone: 'good', detail: `${pct} of the clip watched on average.` };
  if (rate >= 0.35) return { label: 'Below target', tone: 'warn', detail: `${pct} watched. Target is above 50%.` };
  return { label: 'Weak', tone: 'bad', detail: `${pct} watched. The middle is losing people.` };
}

export function replayVerdict(ratio: number | null): Verdict {
  if (ratio === null) return { label: 'No data', tone: 'neutral', detail: 'Needs views and reach.' };
  if (ratio > 1.3) {
    return {
      label: 'Rewatched',
      tone: 'good',
      detail: `${ratio.toFixed(2)} views per viewer. Replays compound watch time.`,
    };
  }
  if (ratio > 1) {
    return { label: 'Some replays', tone: 'neutral', detail: `${ratio.toFixed(2)} views per viewer.` };
  }
  return {
    label: 'No replays',
    tone: 'warn',
    detail: `${ratio.toFixed(2)} views per viewer. Add a loop line.`,
  };
}

export const FUNNEL_STEPS = ['views', 'viewers', 'profile_visits', 'follows'] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number];

export const FUNNEL_LABELS: Record<FunnelStep, string> = {
  views: 'Views',
  viewers: 'Unique Viewers',
  profile_visits: 'Profile Visits',
  follows: 'Follows',
};
