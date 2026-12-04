import 'server-only';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { metricCapabilities } from '@/lib/db/schema';
import {
  ACCOUNT_METRICS,
  ACCOUNT_VARIANTS,
  FEED_METRICS,
  REEL_METRICS,
  STORY_METRICS,
  type AccountVariant,
  fetchAccountInsights,
  fetchMediaInsights,
} from './client';

export type Scope = 'media:REELS' | 'media:FEED' | 'media:STORY' | 'account';

const SCOPE_METRICS: Record<Scope, readonly string[]> = {
  'media:REELS': REEL_METRICS,
  'media:FEED': FEED_METRICS,
  'media:STORY': STORY_METRICS,
  account: ACCOUNT_METRICS,
};

/**
 * A verdict of "this metric is unsupported" is only meaningful if the request
 * itself was valid. These errors mean the probe was broken, not the metric —
 * recording `supported: false` from one of them would permanently disable a
 * metric that works fine.
 */
const INDETERMINATE_PATTERNS = [
  'does not exist',
  'cannot be loaded',
  'missing permissions',
  'invalid oauth',
  'access token',
  'rate limit',
  'please reduce',
  'temporarily blocked',
  'unknown error',
];

export function isIndeterminate(error: string | null): boolean {
  if (!error) return false;
  const lower = error.toLowerCase();
  return INDETERMINATE_PATTERNS.some((p) => lower.includes(p));
}

export type ProbeResult = {
  metric: string;
  /** 'supported' | 'unsupported' | 'indeterminate' — never collapsed to a boolean. */
  verdict: 'supported' | 'unsupported' | 'indeterminate';
  variant: string | null;
  error: string | null;
};

export class ProbeTargetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProbeTargetError';
  }
}

/**
 * Probe each metric individually, try every request shape Meta accepts, and
 * persist only verdicts the API actually justified. An indeterminate result
 * leaves any existing row untouched, so a bad probe cannot make the ingest
 * skip working metrics.
 */
export async function probeScope(
  scope: Scope,
  accessToken: string,
  target: string,
): Promise<ProbeResult[]> {
  if (target.startsWith('seed-')) {
    throw new ProbeTargetError(
      `"${target}" is seeded sample data, not a real Instagram post. Run an ingest first so the probe has genuine media to test against.`,
    );
  }

  const metrics = SCOPE_METRICS[scope];
  const results: ProbeResult[] = [];

  for (const metric of metrics) {
    const attempts: { variant: string; error: string | null; found: boolean }[] = [];

    if (scope === 'account') {
      for (const variant of ACCOUNT_VARIANTS) {
        const res = await fetchAccountInsights(target, [metric], accessToken, {
          variant: variant as AccountVariant,
        });
        attempts.push({
          variant,
          error: res.error,
          found: Boolean(res.data?.data?.some((d) => d.name === metric)),
        });
        if (attempts.at(-1)?.found) break;
      }
    } else {
      const res = await fetchMediaInsights(target, [metric], accessToken);
      attempts.push({
        variant: 'media',
        error: res.error,
        found: Boolean(res.data?.data?.some((d) => d.name === metric)),
      });
    }

    const success = attempts.find((a) => a.found);
    const blocked = attempts.every((a) => isIndeterminate(a.error));

    const result: ProbeResult = success
      ? { metric, verdict: 'supported', variant: success.variant, error: null }
      : blocked
        ? { metric, verdict: 'indeterminate', variant: null, error: attempts[0]?.error ?? null }
        : {
            metric,
            verdict: 'unsupported',
            variant: null,
            error: attempts.find((a) => a.error)?.error ?? null,
          };

    results.push(result);

    // Never write a verdict the API did not justify.
    if (result.verdict === 'indeterminate') continue;

    await db
      .insert(metricCapabilities)
      .values({
        scope,
        metric,
        supported: result.verdict === 'supported',
        variant: result.variant,
        lastError: result.error,
        lastCheckedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [metricCapabilities.scope, metricCapabilities.metric],
        set: {
          supported: result.verdict === 'supported',
          variant: result.variant,
          lastError: result.error,
          lastCheckedAt: new Date(),
        },
      });
  }

  return results;
}

export async function getSupportedMetrics(scope: Scope): Promise<string[] | null> {
  const rows = await db.select().from(metricCapabilities).where(eq(metricCapabilities.scope, scope));
  if (rows.length === 0) return null; // never probed — caller uses the full list
  return rows.filter((r) => r.supported).map((r) => r.metric);
}

/** Supported account metrics grouped by the request shape that returns them. */
export async function getAccountMetricsByVariant(): Promise<Map<AccountVariant, string[]>> {
  const rows = await db
    .select()
    .from(metricCapabilities)
    .where(and(eq(metricCapabilities.scope, 'account'), eq(metricCapabilities.supported, true)));

  const byVariant = new Map<AccountVariant, string[]>();
  for (const row of rows) {
    const variant = (row.variant ?? 'total_value') as AccountVariant;
    byVariant.set(variant, [...(byVariant.get(variant) ?? []), row.metric]);
  }
  return byVariant;
}

export async function getCapabilityMatrix() {
  const rows = await db.select().from(metricCapabilities);
  const byScope = new Map<string, typeof rows>();
  for (const row of rows) {
    byScope.set(row.scope, [...(byScope.get(row.scope) ?? []), row]);
  }
  return byScope;
}

/** Wipe a scope's verdicts, so a probe run against bad data can be undone. */
export async function resetCapabilities(scope?: Scope) {
  if (scope) await db.delete(metricCapabilities).where(eq(metricCapabilities.scope, scope));
  else await db.delete(metricCapabilities);
}

export { SCOPE_METRICS };
