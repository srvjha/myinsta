import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ExternalLink } from 'lucide-react';
import { VelocityChart } from '@/components/charts/velocity-chart';
import { RetentionForm } from '@/components/retention-form';
import { TagEditor } from '@/components/tag-editor';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DeltaCell } from '@/components/ui/delta';
import { Empty } from '@/components/ui/empty';
import { Stat, StatGrid } from '@/components/ui/stat';
import { METRIC_LABELS } from '@/lib/metrics/derive';
import { replayVerdict, skipRateVerdict, watchThroughVerdict } from '@/lib/metrics/verdicts';
import { getPostDetail } from '@/lib/queries';
import { formatCompact, formatDate, formatDuration, formatRatio, pluralise } from '@/lib/utils';

export const metadata: Metadata = { title: 'Post Detail' };
export const dynamic = 'force-dynamic';

const DETAIL_METRICS = [
  'sends_per_reach',
  'engagement_by_reach',
  'saves_per_reach',
  'replay_ratio',
  'watch_through_rate',
  'skip_rate',
] as const;

const VERDICT_TONE = {
  good: 'bg-[var(--good-soft)] text-[var(--good)]',
  warn: 'bg-[var(--warn-soft)] text-[var(--warn)]',
  bad: 'bg-[var(--bad-soft)] text-[var(--bad)]',
  neutral: 'bg-[var(--flat-soft)] text-[var(--fg-muted)]',
} as const;

export default async function PostDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await getPostDetail(id);
  if (!detail) notFound();

  const { media, tags, retention, derived, deltas, velocity, medianVelocity, velocityRatio } = detail;
  const title = tags?.topic ?? media.caption?.split('\n')[0] ?? media.id;

  const velocityRows = velocity.map((point, i) => ({
    hours: point.hours,
    views: point.views,
    median: medianVelocity[i]?.views ?? null,
  }));

  const verdicts = [
    skipRateVerdict(derived.skip_rate),
    watchThroughVerdict(derived.watch_through_rate),
    replayVerdict(derived.replay_ratio),
  ];

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <Link
          href="/posts"
          className="text-sm font-semibold text-[var(--accent)] underline decoration-[var(--fg-subtle)] underline-offset-4 hover:decoration-[var(--accent)]"
        >
          ← Post Explorer
        </Link>
        <h1 className="text-xl font-bold tracking-tight">{title}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--fg-muted)]">
          <Badge tone="outline">{media.mediaProductType ?? media.mediaType ?? 'unknown'}</Badge>
          <span>{formatDate(media.publishedAt)}</span>
          <span aria-hidden="true">·</span>
          <span>{formatDuration(media.durationSeconds ? Number(media.durationSeconds) : null)}</span>
          {media.permalink ? (
            <a
              href={media.permalink}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] underline decoration-[var(--fg-subtle)] underline-offset-4 hover:decoration-[var(--accent)]"
            >
              Open on Instagram
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </a>
          ) : null}
        </div>
      </header>

      <Card>
        <CardHeader
          title="Velocity Curve"
          description="Views by hours since posting, against the account median. Early expansion is the signal."
          as="h2"
        />
        <CardBody>
          <VelocityChart rows={velocityRows} />
          <p className="mt-2 text-sm text-[var(--fg-muted)]">
            Velocity ratio (24h ÷ 1h):{' '}
            <span className="tnum font-semibold text-[var(--fg)]">{formatRatio(velocityRatio)}</span>
            {medianVelocity[0]?.sampleSize ? (
              <>
                {' '}
                — median curve from {pluralise(medianVelocity[0].sampleSize, 'post')}.
              </>
            ) : null}
          </p>
        </CardBody>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader
            title="Derived Metrics"
            description="Each value against the median of this account’s comparable posts."
            as="h2"
          />
          <CardBody>
            <dl className="flex flex-col divide-y divide-[var(--border)]">
              {DETAIL_METRICS.map((metric) => (
                <div key={metric} className="flex items-center justify-between gap-3 py-2 first:pt-0">
                  <dt className="text-sm text-[var(--fg-muted)]">{METRIC_LABELS[metric]}</dt>
                  <dd>
                    <DeltaCell metric={metric} delta={deltas[metric]} />
                  </dd>
                </div>
              ))}
            </dl>
          </CardBody>
        </Card>

        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader title="Plain-Language Read" as="h2" />
            <CardBody className="flex flex-col gap-2.5">
              {verdicts.map((verdict) => (
                <div key={verdict.label} className="flex flex-wrap items-baseline gap-2">
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-xs font-bold ${VERDICT_TONE[verdict.tone]}`}
                  >
                    {verdict.label}
                  </span>
                  <span className="min-w-0 flex-1 text-sm leading-relaxed text-[var(--fg-muted)]">
                    {verdict.detail}
                  </span>
                </div>
              ))}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Raw Counters" as="h2" />
            <StatGrid className="grid-cols-2 sm:grid-cols-3 lg:grid-cols-3">
              <Stat label="Views" value={formatCompact(detail.snapshots.at(-1)?.views ?? null)} />
              <Stat label="Reach" value={formatCompact(detail.snapshots.at(-1)?.reach ?? null)} />
              <Stat label="Shares" value={formatCompact(detail.snapshots.at(-1)?.shares ?? null)} />
              <Stat label="Saves" value={formatCompact(detail.snapshots.at(-1)?.saved ?? null)} />
              <Stat label="Likes" value={formatCompact(detail.snapshots.at(-1)?.likes ?? null)} />
              <Stat
                label="Comments"
                value={formatCompact(detail.snapshots.at(-1)?.comments ?? null)}
              />
            </StatGrid>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Manual Retention Entry"
          description="The per-second curve is app-only. Read these off the Instagram app for posts worth the two minutes."
          as="h2"
        />
        <CardBody>
          <RetentionForm mediaId={media.id} initial={retention} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Experiment Tags"
          description="Without these there is no independent variable, and the comparisons have nothing to compare."
          as="h2"
          action={tags ? <Badge tone="good">Tagged</Badge> : <Badge tone="warn">Untagged</Badge>}
        />
        <CardBody>
          <TagEditor mediaId={media.id} initial={tags} />
        </CardBody>
      </Card>

      {detail.snapshots.length === 0 ? (
        <Empty title="No snapshots for this post">
          It exists in the media table but has never been snapshotted. Run an ingest to start its
          time series.
        </Empty>
      ) : null}
    </div>
  );
}
