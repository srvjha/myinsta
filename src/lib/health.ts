import 'server-only';
import { and, asc, count, desc, eq, gte, isNotNull } from 'drizzle-orm';
import { db } from '@/lib/db';
import { ingestRuns, scheduledPosts } from '@/lib/db/schema';
import { getTokenState, type TokenState } from '@/lib/ig/token';

/**
 * Is data collection working, and what runs next?
 *
 * The dashboard answers this first because every number below it is only as
 * good as the last successful collection. A stale page that looks healthy is
 * worse than one that says plainly "these numbers are three days old".
 *
 * The schedules here mirror .github/workflows/*.yml and src/lib/scheduler.ts.
 * They are stated, not discovered: nothing in the database records a future
 * run, so if those files change, change these too.
 */

export type Tone = 'good' | 'warn' | 'bad' | 'neutral';

export type HealthCheck = {
  key: 'connection' | 'collection' | 'publishing';
  label: string;
  /** Two to five words, the thing to read at a glance. */
  status: string;
  /** One sentence of context. */
  detail: string;
  tone: Tone;
};

export type UpcomingJob = {
  label: string;
  /** Null when the time cannot be known ahead (e.g. no token). */
  at: Date | null;
  detail: string;
};

export type SystemHealth = {
  overall: Tone;
  headline: string;
  checks: HealthCheck[];
  upcoming: UpcomingJob[];
  token: TokenState | null;
  lastRun: typeof ingestRuns.$inferSelect | null;
  /** Hours since the last collection that finished, null when none ever has. */
  hoursSinceCollection: number | null;
  failedPublishes: number;
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Mirrors REFRESH_WINDOW_DAYS in lib/ig/token.ts. */
const TOKEN_REFRESH_WINDOW_DAYS = 10;
/** Ingest runs hourly from GitHub Actions; a few missed hours is noise. */
const COLLECTION_STALE_HOURS = 3;
const COLLECTION_DEAD_HOURS = 26;

function nextTopOfHourUtc(now: Date): Date {
  const next = new Date(now);
  next.setUTCMinutes(0, 0, 0);
  next.setUTCHours(next.getUTCHours() + 1);
  return next;
}

function tokenCheck(token: TokenState | null): HealthCheck {
  if (!token) {
    return {
      key: 'connection',
      label: 'Instagram connection',
      status: 'Not connected',
      detail: 'No access token is stored, so nothing can be collected. Connect from Settings.',
      tone: 'bad',
    };
  }
  if (token.lastError) {
    return {
      key: 'connection',
      label: 'Instagram connection',
      status: 'Renewal failed',
      detail: `The last renewal attempt failed: ${token.lastError}`,
      tone: 'bad',
    };
  }
  const days = token.daysRemaining;
  if (days !== null && days <= 0) {
    return {
      key: 'connection',
      label: 'Instagram connection',
      status: 'Token expired',
      detail: 'An expired token cannot be renewed automatically. Generate a new one from Settings.',
      tone: 'bad',
    };
  }
  if (days !== null && days <= TOKEN_REFRESH_WINDOW_DAYS) {
    return {
      key: 'connection',
      label: 'Instagram connection',
      status: `Expires in ${days} day${days === 1 ? '' : 's'}`,
      detail: 'It should renew itself within the next few hours. If this stays, renew it by hand.',
      tone: 'warn',
    };
  }
  return {
    key: 'connection',
    label: 'Instagram connection',
    status: 'Connected',
    detail:
      days === null
        ? 'Using the token from .env, so its expiry date is unknown.'
        : `Token is good for ${days} more days and renews itself automatically.`,
    tone: days === null ? 'neutral' : 'good',
  };
}

function collectionCheck(
  run: typeof ingestRuns.$inferSelect | null,
  hours: number | null,
): HealthCheck {
  if (!run) {
    return {
      key: 'collection',
      label: 'Data collection',
      status: 'Never run',
      detail: 'Nothing has been collected yet. Press Refresh to run the first collection.',
      tone: 'bad',
    };
  }
  if (!run.finishedAt && run.startedAt && Date.now() - run.startedAt.getTime() < HOUR) {
    return {
      key: 'collection',
      label: 'Data collection',
      status: 'Running now',
      detail: 'A collection started a moment ago. Reload in a minute for fresh numbers.',
      tone: 'neutral',
    };
  }
  if (run.ok === false || !run.finishedAt) {
    return {
      key: 'collection',
      label: 'Data collection',
      status: 'Last run failed',
      detail: 'The most recent collection did not finish. The numbers below are from the run before it.',
      tone: 'bad',
    };
  }

  const warnings = Array.isArray(run.errors) ? run.errors.length : 0;
  const what = `Updated ${run.mediaSnapshotted ?? 0} posts${run.accountSnapshotted ? ' and the account totals' : ''}`;
  const caveat = warnings > 0 ? `, with ${warnings} metric${warnings === 1 ? '' : 's'} Instagram did not return` : '';

  if (hours !== null && hours >= COLLECTION_DEAD_HOURS) {
    return {
      key: 'collection',
      label: 'Data collection',
      status: 'Stopped',
      detail: `Nothing collected for ${Math.round(hours / 24) || 1} day(s). The hourly job is not reaching the app — press Refresh to collect now.`,
      tone: 'bad',
    };
  }
  if (hours !== null && hours >= COLLECTION_STALE_HOURS) {
    return {
      key: 'collection',
      label: 'Data collection',
      status: 'Running late',
      detail: `${what}${caveat}. It should run every hour, so a few runs have been missed.`,
      tone: 'warn',
    };
  }
  return {
    key: 'collection',
    label: 'Data collection',
    status: 'Up to date',
    detail: `${what}${caveat}.`,
    tone: 'good',
  };
}

export async function getSystemHealth(now = new Date()): Promise<SystemHealth> {
  const since = new Date(now.getTime() - 14 * DAY);

  const [token, lastRunRows, lastFinishedRows, failedRows, nextPostRows] = await Promise.all([
    getTokenState().catch(() => null),
    db.select().from(ingestRuns).orderBy(desc(ingestRuns.startedAt)).limit(1),
    db
      .select({ finishedAt: ingestRuns.finishedAt })
      .from(ingestRuns)
      // ok defaults true and Postgres sorts nulls first on DESC, so a run still
      // in flight (or killed mid-way) would otherwise mask staleness forever.
      .where(and(eq(ingestRuns.ok, true), isNotNull(ingestRuns.finishedAt)))
      .orderBy(desc(ingestRuns.finishedAt))
      .limit(1),
    db
      .select({ n: count() })
      .from(scheduledPosts)
      .where(and(eq(scheduledPosts.status, 'failed'), gte(scheduledPosts.updatedAt, since))),
    db
      .select({ at: scheduledPosts.scheduledFor, caption: scheduledPosts.caption })
      .from(scheduledPosts)
      .where(and(eq(scheduledPosts.status, 'scheduled'), isNotNull(scheduledPosts.scheduledFor)))
      .orderBy(asc(scheduledPosts.scheduledFor))
      .limit(1),
  ]);

  const lastRun = lastRunRows[0] ?? null;
  const lastFinished = lastFinishedRows[0]?.finishedAt ?? null;
  const hoursSinceCollection = lastFinished ? (now.getTime() - lastFinished.getTime()) / HOUR : null;
  const failedPublishes = failedRows[0]?.n ?? 0;
  const nextPost = nextPostRows[0] ?? null;

  const checks: HealthCheck[] = [tokenCheck(token), collectionCheck(lastRun, hoursSinceCollection)];

  checks.push(
    failedPublishes > 0
      ? {
          key: 'publishing',
          label: 'Scheduled posts',
          status: `${failedPublishes} failed`,
          detail: 'A scheduled post did not go out in the last two weeks. Open Create to retry it.',
          tone: 'warn',
        }
      : {
          key: 'publishing',
          label: 'Scheduled posts',
          status: nextPost?.at ? 'Queued' : 'Nothing queued',
          detail: nextPost?.at
            ? 'The next reel is queued and will publish on time while the app is running.'
            : 'No reel is scheduled. That is fine if you post by hand.',
          tone: 'neutral',
        },
  );

  const upcoming: UpcomingJob[] = [
    {
      label: 'Next data collection',
      at: token ? nextTopOfHourUtc(now) : null,
      detail: 'Hourly, from GitHub Actions — only when the app is deployed and reachable.',
    },
  ];

  if (token?.expiresAt) {
    const renewAt = new Date(token.expiresAt.getTime() - TOKEN_REFRESH_WINDOW_DAYS * DAY);
    upcoming.push({
      label: 'Token renewal',
      at: renewAt.getTime() > now.getTime() ? renewAt : now,
      detail: 'Checked every 6 hours by the app; it renews once inside the last 10 days.',
    });
  }

  if (nextPost?.at) {
    upcoming.push({
      label: 'Next scheduled reel',
      at: nextPost.at,
      detail: nextPost.caption.split('\n')[0]?.slice(0, 60) || 'Untitled',
    });
  }

  upcoming.sort((a, b) => (a.at?.getTime() ?? Infinity) - (b.at?.getTime() ?? Infinity));

  const worst: Tone = checks.some((c) => c.tone === 'bad')
    ? 'bad'
    : checks.some((c) => c.tone === 'warn')
      ? 'warn'
      : 'good';

  const headline =
    worst === 'good'
      ? 'Everything is collecting normally'
      : worst === 'warn'
        ? 'Collecting, with something to watch'
        : 'Collection needs attention';

  return {
    overall: worst,
    headline,
    checks,
    upcoming,
    token,
    lastRun,
    hoursSinceCollection,
    failedPublishes,
  };
}
