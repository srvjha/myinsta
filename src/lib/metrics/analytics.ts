import 'server-only';
import { getPostRows, type PostRow } from '@/lib/queries';

/**
 * Derived breakdowns for the dashboard. All of it comes from data already
 * collected — captions carry the hashtags, published_at carries the timing —
 * so none of this needs another API call.
 */

export type Kpi = {
  followers: number | null;
  posts: number;
  reels: number;
  carousels: number;
  views: number | null;
  reach: number | null;
  interactions: number | null;
  engagementRate: number | null;
  medianSkipRate: number | null;
  medianWatchThrough: number | null;
  bestSendsPerReach: number | null;
  taggedShare: number;
};

function sum(values: (number | null | undefined)[]): number | null {
  const present = values.filter((v): v is number => typeof v === 'number');
  return present.length === 0 ? null : present.reduce((a, b) => a + b, 0);
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function computeKpis(posts: PostRow[], followers: number | null): Kpi {
  const views = sum(posts.map((p) => p.raw.views));
  const reach = sum(posts.map((p) => p.raw.reach));
  const interactions = sum(posts.map((p) => p.raw.totalInteractions));

  return {
    followers,
    posts: posts.length,
    reels: posts.filter((p) => p.productType === 'REELS').length,
    carousels: posts.filter((p) => p.productType !== 'REELS').length,
    views,
    reach,
    interactions,
    engagementRate: interactions !== null && reach ? interactions / reach : null,
    medianSkipRate: median(
      posts.map((p) => p.deltas.skip_rate?.value).filter((v): v is number => v !== null && v !== undefined),
    ),
    medianWatchThrough: median(
      posts
        .map((p) => p.deltas.watch_through_rate?.value)
        .filter((v): v is number => v !== null && v !== undefined),
    ),
    bestSendsPerReach: Math.max(
      ...posts.map((p) => p.deltas.sends_per_reach?.value ?? 0),
      0,
    ) || null,
    taggedShare: posts.length === 0 ? 0 : posts.filter((p) => p.tags).length / posts.length,
  };
}

/* ------------------------------------------------------------------ *
 * Hashtags
 * ------------------------------------------------------------------ */
export type HashtagRow = {
  tag: string;
  uses: number;
  avgEngagement: number | null;
  avgReach: number | null;
  totalReach: number | null;
};

/**
 * Hashtag performance, from the captions already stored.
 *
 * Only tags used on two or more posts are ranked: a tag on a single post is
 * indistinguishable from the post itself, and ranking it would just restate
 * which post did well under a different label.
 */
export function computeHashtags(posts: PostRow[], minUses = 2): HashtagRow[] {
  const byTag = new Map<string, PostRow[]>();

  for (const post of posts) {
    if (!post.caption) continue;
    // Lowercased and de-duplicated per post, so repeating a tag in one
    // caption does not count twice.
    const tags = new Set(
      [...post.caption.matchAll(/#([\p{L}\p{N}_]{2,40})/gu)].map((m) => m[1].toLowerCase()),
    );
    for (const tag of tags) {
      byTag.set(tag, [...(byTag.get(tag) ?? []), post]);
    }
  }

  const rows: HashtagRow[] = [];
  for (const [tag, group] of byTag) {
    if (group.length < minUses) continue;
    const engagements = group
      .map((p) => p.deltas.engagement_by_reach?.value)
      .filter((v): v is number => v !== null && v !== undefined);
    const reaches = group.map((p) => p.raw.reach).filter((v): v is number => v !== null);

    rows.push({
      tag,
      uses: group.length,
      avgEngagement: engagements.length
        ? engagements.reduce((a, b) => a + b, 0) / engagements.length
        : null,
      avgReach: reaches.length ? reaches.reduce((a, b) => a + b, 0) / reaches.length : null,
      totalReach: reaches.length ? reaches.reduce((a, b) => a + b, 0) : null,
    });
  }

  return rows.sort((a, b) => (b.avgEngagement ?? 0) - (a.avgEngagement ?? 0));
}

/* ------------------------------------------------------------------ *
 * Timing
 * ------------------------------------------------------------------ */
export type PatternCell = { day: number; hour: number; posts: number; avgEngagement: number | null };

export const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** Day-by-hour grid of when posts went out, and how they did. */
export function computePostingPattern(posts: PostRow[], timeZone: string): PatternCell[] {
  const cells = new Map<string, { posts: number; engagements: number[] }>();

  for (const post of posts) {
    const { day, hour } = localDayHour(post.publishedAt, timeZone);
    const key = `${day}-${hour}`;
    const cell = cells.get(key) ?? { posts: 0, engagements: [] };
    cell.posts += 1;
    const engagement = post.deltas.engagement_by_reach?.value;
    if (engagement !== null && engagement !== undefined) cell.engagements.push(engagement);
    cells.set(key, cell);
  }

  const out: PatternCell[] = [];
  for (let day = 0; day < 7; day += 1) {
    for (let hour = 0; hour < 24; hour += 1) {
      const cell = cells.get(`${day}-${hour}`);
      out.push({
        day,
        hour,
        posts: cell?.posts ?? 0,
        avgEngagement: cell?.engagements.length
          ? cell.engagements.reduce((a, b) => a + b, 0) / cell.engagements.length
          : null,
      });
    }
  }
  return out;
}

/**
 * Renders a date in the account's timezone, because "posted at 9pm" means
 * 9pm in your TIMEZONE, not wherever the server happens to run.
 */
function localDayHour(date: Date, timeZone: string): { day: number; hour: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    hour: 'numeric',
    hour12: false,
  }).formatToParts(date);

  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const index = DAY_LABELS.indexOf(weekday as (typeof DAY_LABELS)[number]);
  return { day: index === -1 ? 0 : index, hour: hour % 24 };
}

export type TimeSlot = { label: string; posts: number; avgEngagement: number };

/**
 * Best posting windows, in three-hour blocks.
 *
 * Honest caveat carried in the UI: at 26 posts most blocks hold one post, so
 * this describes when this account happened to post well, not when its
 * audience is most active. It needs far more posts to mean the latter.
 */
export function computeBestTimes(posts: PostRow[], timeZone: string, limit = 3): TimeSlot[] {
  const blocks = new Map<string, { engagements: number[]; posts: number }>();

  for (const post of posts) {
    const engagement = post.deltas.engagement_by_reach?.value;
    if (engagement === null || engagement === undefined) continue;
    const { day, hour } = localDayHour(post.publishedAt, timeZone);
    const block = Math.floor(hour / 3) * 3;
    const key = `${day}-${block}`;
    const entry = blocks.get(key) ?? { engagements: [], posts: 0 };
    entry.engagements.push(engagement);
    entry.posts += 1;
    blocks.set(key, entry);
  }

  const format = (hour: number) => {
    const suffix = hour < 12 ? 'am' : 'pm';
    const twelve = hour % 12 === 0 ? 12 : hour % 12;
    return `${twelve}${suffix}`;
  };

  return [...blocks.entries()]
    .map(([key, entry]) => {
      const [day, block] = key.split('-').map(Number);
      return {
        label: `${DAY_LABELS[day]} ${format(block)}–${format((block + 3) % 24)}`,
        posts: entry.posts,
        avgEngagement: entry.engagements.reduce((a, b) => a + b, 0) / entry.engagements.length,
      };
    })
    .sort((a, b) => b.avgEngagement - a.avgEngagement)
    .slice(0, limit);
}

/* ------------------------------------------------------------------ *
 * Format and cluster performance
 * ------------------------------------------------------------------ */
export type GroupRow = {
  key: string;
  posts: number;
  avgReach: number | null;
  avgEngagement: number | null;
  avgSends: number | null;
};

function groupBy(posts: PostRow[], pick: (post: PostRow) => string | null): GroupRow[] {
  const groups = new Map<string, PostRow[]>();
  for (const post of posts) {
    const key = pick(post);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), post]);
  }

  const mean = (values: (number | null | undefined)[]) => {
    const present = values.filter((v): v is number => typeof v === 'number');
    return present.length ? present.reduce((a, b) => a + b, 0) / present.length : null;
  };

  return [...groups.entries()]
    .map(([key, group]) => ({
      key,
      posts: group.length,
      avgReach: mean(group.map((p) => p.raw.reach)),
      avgEngagement: mean(group.map((p) => p.deltas.engagement_by_reach?.value)),
      avgSends: mean(group.map((p) => p.deltas.sends_per_reach?.value)),
    }))
    .sort((a, b) => (b.avgEngagement ?? 0) - (a.avgEngagement ?? 0));
}

export function computeFormatPerformance(posts: PostRow[]): GroupRow[] {
  return groupBy(posts, (post) => (post.productType === 'REELS' ? 'Reels' : 'Carousels'));
}

export function computeClusterPerformance(posts: PostRow[]): GroupRow[] {
  return groupBy(posts, (post) => post.tags?.topicCluster ?? null);
}

/**
 * Performance by what a post is FOR. This is the axis the content plan is
 * built on, so it is the one that tells you whether the mix is working.
 */
export function computePillarPerformance(posts: PostRow[]): GroupRow[] {
  return groupBy(posts, (post) => post.tags?.pillar ?? null);
}

export async function loadAnalytics(timeZone: string, followers: number | null) {
  const posts = await getPostRows(300);
  return {
    posts,
    kpis: computeKpis(posts, followers),
    hashtags: computeHashtags(posts),
    pattern: computePostingPattern(posts, timeZone),
    bestTimes: computeBestTimes(posts, timeZone),
    formats: computeFormatPerformance(posts),
    clusters: computeClusterPerformance(posts),
    pillars: computePillarPerformance(posts),
  };
}
