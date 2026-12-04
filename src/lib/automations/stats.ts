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
