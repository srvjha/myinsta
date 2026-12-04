import type { Metadata } from 'next';
import { ChevronDown } from 'lucide-react';
import { FollowerGrowthChart, type GrowthPoint, type PostMarker } from '@/components/charts/follower-growth';
import { PostingHeatmap } from '@/components/charts/posting-heatmap';
import { RankBars } from '@/components/charts/rank-bars';
import { AccountTotals } from '@/components/dashboard/account-totals';
import { HealthPanel } from '@/components/dashboard/health-panel';
import { PeriodSummary } from '@/components/dashboard/period-summary';
import { PostSpotlight } from '@/components/dashboard/post-spotlight';
import { RefreshButton } from '@/components/refresh-button';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { getEnv } from '@/lib/env';
import { getSystemHealth } from '@/lib/health';
import { loadAnalytics } from '@/lib/metrics/analytics';
import { PILLAR_LABELS } from '@/lib/metrics/enums';
import { comparePeriods, PERIOD_OPTIONS, spotlight, type PeriodDays } from '@/lib/metrics/period';
import { getProfile } from '@/lib/profile';
import { getAccountSeries } from '@/lib/queries';
import { formatCompact, formatDate, formatPercent, pluralise } from '@/lib/utils';

export const metadata: Metadata = { title: 'Dashboard' };
export const dynamic = 'force-dynamic';

/**
 * The dashboard answers three questions, in this order, and nothing else
 * above the fold:
 *
 *   1. Is data collection working?          → HealthPanel
 *   2. How is the account doing vs before?  → PeriodSummary
 *   3. What is working, what is not, why?   → PostSpotlight
 *
 * The breakdowns (pillar, topic, timing, follower history) are still here,
 * folded away underneath, because they are for digging rather than for
 * reading every morning.
 */
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const env = getEnv();
  const params = await searchParams;
  const requested = Number(params.period);
  const days: PeriodDays = (PERIOD_OPTIONS as readonly number[]).includes(requested)
    ? (requested as PeriodDays)
    : 30;

  const now = new Date();
  const [series, health, profile] = await Promise.all([
    getAccountSeries(400).catch(() => []),
    getSystemHealth(now),
    getProfile().catch(() => null),
  ]);

  const latestAccount = series.at(-1) ?? null;
  const analytics = await loadAnalytics(env.TIMEZONE, latestAccount?.followerCount ?? null).catch(
    () => null,
  );
  const posts = analytics?.posts ?? [];

  const period = comparePeriods(posts, series, days, now);

  // Judge the period's own posts when there are enough of them; otherwise
  // the most recent dozen, and say so.
  const periodPool = period.current.posts.filter((p) => p.raw.reach !== null);
  const usePeriodPool = periodPool.length >= 4;
  const pool = usePeriodPool
    ? periodPool
    : [...posts].sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime()).slice(0, 12);
  const { top, weak } = spotlight(pool, now);
  const scopeLabel = usePeriodPool
    ? `${pluralise(pool.length, 'post')} from the last ${days} days`
    : `Your last ${pluralise(pool.length, 'post')} (too few in the last ${days} days to judge alone)`;

  /* ---------- The folded-away detail ---------- */
  const followerPoints: GrowthPoint[] = series.map((s) => ({
    t: new Date(s.capturedAt).getTime(),
    label: formatDate(s.capturedAt, env.TIMEZONE),
    followers: s.followerCount,
  }));
  const markers: PostMarker[] = posts
    .map((p) => {
      const label = formatDate(p.publishedAt, env.TIMEZONE);
      return { id: p.id, label, followers: followerPoints.find((fp) => fp.label === label)?.followers ?? null };
    })
    .filter((m) => m.followers !== null);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Dashboard</h1>
          <p className="mt-0.5 text-sm text-[var(--fg-muted)]">
            Is it running, how are you doing, and what is working.
          </p>
        </div>
        <RefreshButton />
      </header>

      <AccountTotals
        followers={latestAccount?.followerCount ?? null}
        followersAt={latestAccount?.capturedAt ?? null}
        posts={posts}
        profilePostCount={profile?.mediaCount ?? null}
        timeZone={env.TIMEZONE}
      />

      <HealthPanel health={health} timeZone={env.TIMEZONE} />

      <PeriodSummary period={period} timeZone={env.TIMEZONE} />

      <PostSpotlight top={top} weak={weak} scopeLabel={scopeLabel} timeZone={env.TIMEZONE} />

      <details className="group card">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
          <span>
            <span className="block text-sm font-semibold">More detail</span>
            <span className="block text-xs text-[var(--fg-muted)]">
              Performance by pillar and topic, when you post, and follower history.
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className="size-4 shrink-0 text-[var(--fg-subtle)] transition-transform duration-150 group-open:rotate-180"
          />
        </summary>

        <div className="flex flex-col gap-5 border-t border-[var(--border)] p-4">
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="By pillar"
                description="Average engagement rate for each kind of post. Tagged posts only."
                as="h3"
              />
              <CardBody>
                <RankBars
                  rows={(analytics?.pillars ?? []).map((row) => ({
                    label: PILLAR_LABELS[row.key as keyof typeof PILLAR_LABELS] ?? row.key,
                    value: row.avgEngagement,
                    count: row.posts,
                    meta: `${formatCompact(row.avgReach)} reach`,
                  }))}
                  emptyLabel="Tag posts with a pillar and this fills in."
                />
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="By topic"
                description="Average engagement rate per topic. Tagged posts only."
                as="h3"
              />
              <CardBody>
                <RankBars
                  rows={(analytics?.clusters ?? []).map((row) => ({
                    label: row.key,
                    value: row.avgEngagement,
                    count: row.posts,
                    meta: `${formatPercent(row.avgSends, 2)} shared`,
                  }))}
                  emptyLabel="No tagged posts yet."
                />
              </CardBody>
            </Card>
          </div>

          <Card>
            <CardHeader
              title="When you post"
              description="Shaded by engagement. Empty cells are times you have not tried, not bad times."
              as="h3"
              action={
                (analytics?.bestTimes ?? []).length > 0 ? (
                  <span className="flex flex-wrap gap-1.5">
                    {(analytics?.bestTimes ?? []).map((slot) => (
                      <Badge key={slot.label} tone="outline">
                        {slot.label} · {formatPercent(slot.avgEngagement, 1)}
                      </Badge>
                    ))}
                  </span>
                ) : null
              }
            />
            <CardBody>
              <PostingHeatmap cells={analytics?.pattern ?? []} timeZone={env.TIMEZONE} />
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Follower history"
              description="Dots mark days you posted, so a jump can be traced to a post."
              as="h3"
            />
            <CardBody>
              <FollowerGrowthChart points={followerPoints} markers={markers} />
            </CardBody>
          </Card>
        </div>
      </details>
    </div>
  );
}
