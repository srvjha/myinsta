import 'server-only';
import { sql as raw } from 'drizzle-orm';
import { db } from '@/lib/db';
import { dmSends } from '@/lib/db/schema';

export type AutomationStats = {
  /** Comments the rule matched and claimed, sent or not. */
  matched: number;
  sent: number;
  taps: number;
  replies: number;
  publicReplies: number;
  failed: number;
  lastActivity: Date | null;
};

export const EMPTY_STATS: AutomationStats = {
  matched: 0,
  sent: 0,
  taps: 0,
  replies: 0,
  publicReplies: 0,
  failed: 0,
  lastActivity: null,
};

/**
 * One grouped query for every rule, rather than a count per card.
 *
 * Tap rate is the number that matters here: it is the share of people who
 * opted in after the first message, and it is the only step of this funnel
 * the wording actually controls.
 */
export async function loadAutomationStats(): Promise<Map<number, AutomationStats>> {
  const rows = await db
    .select({
      automationId: dmSends.automationId,
      matched: raw<number>`count(*)::int`,
      sent: raw<number>`count(*) filter (where ${dmSends.status} = 'sent')::int`,
      taps: raw<number>`count(${dmSends.tappedAt})::int`,
      replies: raw<number>`count(${dmSends.repliedAt})::int`,
      publicReplies: raw<number>`count(*) filter (where ${dmSends.publicReplied})::int`,
      failed: raw<number>`count(*) filter (where ${dmSends.status} = 'failed')::int`,
      lastActivity: raw<Date | null>`max(${dmSends.createdAt})`,
    })
    .from(dmSends)
    .groupBy(dmSends.automationId)
    .catch(() => []);

  const map = new Map<number, AutomationStats>();
  for (const row of rows) {
    if (row.automationId === null) continue;
    map.set(row.automationId, {
      matched: row.matched,
      sent: row.sent,
      taps: row.taps,
      replies: row.replies,
      publicReplies: row.publicReplies,
      failed: row.failed,
      lastActivity: row.lastActivity ? new Date(row.lastActivity) : null,
    });
  }
  return map;
}

/** Share as a 0..1 ratio, with an explicit null when the base is zero. */
export function rate(part: number, whole: number): number | null {
  return whole > 0 ? part / whole : null;
}

const DAY_MS = 86_400_000;

/** Failures in the last week: the "needs attention" signal on the list. */
export async function loadRecentFailures(days = 7): Promise<Map<number, number>> {
  const since = new Date(Date.now() - days * DAY_MS).toISOString();
  const rows = await db
    .select({
      automationId: dmSends.automationId,
      failed: raw<number>`count(*)::int`,
    })
    .from(dmSends)
    .where(raw`${dmSends.status} = 'failed' and ${dmSends.createdAt} >= ${since}::timestamptz`)
    .groupBy(dmSends.automationId)
    .catch(() => []);
  const map = new Map<number, number>();
  for (const row of rows) if (row.automationId !== null) map.set(row.automationId, row.failed);
  return map;
}

export type DailyPoint = { day: string; sent: number; taps: number };
export type PostBreakdown = {
  mediaId: string;
  caption: string | null;
  permalink: string | null;
  publishedAt: Date | null;
  matched: number;
  sent: number;
  taps: number;
  replies: number;
};
export type StatusCount = { status: string; count: number };

export type AutomationReport = {
  stats: AutomationStats;
  followUps: number;
  daily: DailyPoint[];
  posts: PostBreakdown[];
  statuses: StatusCount[];
  sends: (typeof dmSends.$inferSelect)[];
};

/**
 * Everything the detail page shows for one rule, in four queries run
 * together. Days with no activity are filled with zeros so the chart has a
 * real time axis rather than joining the busy days into a false line.
 */
export async function loadAutomationReport(id: number, days = 30): Promise<AutomationReport> {
  const since = new Date(Date.now() - (days - 1) * DAY_MS);
  since.setUTCHours(0, 0, 0, 0);
  const sinceIso = since.toISOString();

  const [statsRows, dailyRows, postRows, statusRows, sends] = await Promise.all([
    db
      .select({
        matched: raw<number>`count(*)::int`,
        sent: raw<number>`count(*) filter (where ${dmSends.status} = 'sent')::int`,
        taps: raw<number>`count(${dmSends.tappedAt})::int`,
        replies: raw<number>`count(${dmSends.repliedAt})::int`,
        publicReplies: raw<number>`count(*) filter (where ${dmSends.publicReplied})::int`,
        failed: raw<number>`count(*) filter (where ${dmSends.status} = 'failed')::int`,
        followUps: raw<number>`count(${dmSends.followedUpAt})::int`,
        lastActivity: raw<Date | null>`max(${dmSends.createdAt})`,
      })
      .from(dmSends)
      .where(raw`${dmSends.automationId} = ${id}`),
    db
      .select({
        day: raw<string>`to_char(date_trunc('day', ${dmSends.createdAt} at time zone 'UTC'), 'YYYY-MM-DD')`,
        sent: raw<number>`count(*) filter (where ${dmSends.status} = 'sent')::int`,
        taps: raw<number>`count(${dmSends.tappedAt})::int`,
      })
      .from(dmSends)
      .where(raw`${dmSends.automationId} = ${id} and ${dmSends.createdAt} >= ${sinceIso}::timestamptz`)
      .groupBy(raw`1`),
    db.execute<{
      media_id: string;
      caption: string | null;
      permalink: string | null;
      published_at: string | null;
      matched: number;
      sent: number;
      taps: number;
      replies: number;
    }>(raw`
      select s.media_id, m.caption, m.permalink, m.published_at,
        count(*)::int as matched,
        count(*) filter (where s.status = 'sent')::int as sent,
        count(s.tapped_at) filter (where s.status = 'sent')::int as taps,
        count(s.replied_at)::int as replies
      from dm_sends s
      left join media m on m.id = s.media_id
      where s.automation_id = ${id} and s.media_id is not null
      group by s.media_id, m.caption, m.permalink, m.published_at
      order by matched desc
      limit 20`),
    db
      .select({ status: dmSends.status, count: raw<number>`count(*)::int` })
      .from(dmSends)
      .where(raw`${dmSends.automationId} = ${id}`)
      .groupBy(dmSends.status),
    db
      .select()
      .from(dmSends)
      .where(raw`${dmSends.automationId} = ${id}`)
      .orderBy(raw`${dmSends.createdAt} desc`)
      .limit(200),
  ]);

  const s = statsRows[0];
  const byDay = new Map(dailyRows.map((r) => [r.day, r]));
  const daily: DailyPoint[] = [];
  for (let i = 0; i < days; i += 1) {
    const day = new Date(since.getTime() + i * DAY_MS).toISOString().slice(0, 10);
    const row = byDay.get(day);
    daily.push({ day, sent: row?.sent ?? 0, taps: row?.taps ?? 0 });
  }

  return {
    stats: s
      ? {
          matched: s.matched,
          sent: s.sent,
          taps: s.taps,
          replies: s.replies,
          publicReplies: s.publicReplies,
          failed: s.failed,
          lastActivity: s.lastActivity ? new Date(s.lastActivity) : null,
        }
      : EMPTY_STATS,
    followUps: s?.followUps ?? 0,
    daily,
    posts: [...postRows].map((r) => ({
      mediaId: r.media_id,
      caption: r.caption,
      permalink: r.permalink,
      publishedAt: r.published_at ? new Date(r.published_at) : null,
      matched: r.matched,
      sent: r.sent,
      taps: r.taps,
      replies: r.replies,
    })),
    statuses: statusRows.sort((a, b) => b.count - a.count),
    sends,
  };
}
