import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { Delta } from '@/lib/metrics/medians';
import { formatMetric } from '@/lib/metrics/derive';
import { cn, formatDeltaCompact, formatSignedPercent, pluralise } from '@/lib/utils';

const BAND_STYLE: Record<Delta['band'], string> = {
  strong: 'bg-[var(--good-soft)] text-[var(--good)]',
  good: 'bg-[var(--good-soft)]/60 text-[var(--good)]',
  flat: 'bg-[var(--flat-soft)] text-[var(--fg-muted)]',
  weak: 'bg-[var(--bad-soft)] text-[var(--bad)]',
  unknown: 'text-[var(--fg-subtle)]',
};

/**
 * Every metric reads as a delta from this account's own rolling median, with
 * the sample size in the tooltip — a median of 3 posts is not a benchmark and
 * the UI should not let that be forgotten.
 */
export function DeltaCell({
  metric,
  delta,
  className,
}: {
  metric: string;
  delta: Delta;
  className?: string;
}) {
  const value = formatMetric(metric, delta.value);
  const hasDelta = delta.delta !== null;
  const Icon =
    !hasDelta || delta.band === 'flat'
      ? Minus
      : (delta.delta ?? 0) > 0
        ? ArrowUpRight
        : ArrowDownRight;

  const title = hasDelta
    ? `${formatSignedPercent(delta.delta)} vs a median of ${formatMetric(metric, delta.median)} across ${pluralise(delta.sampleSize, 'comparable post')}`
    : delta.sampleSize > 0
      ? `No comparison available yet (${pluralise(delta.sampleSize, 'comparable post')})`
      : 'No comparable posts yet';

  return (
    <span
      className={cn('inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5', BAND_STYLE[delta.band], className)}
      title={title}
    >
      <span className="tnum font-semibold">{value}</span>
      {hasDelta ? (
        <span className="inline-flex items-center gap-0.5 text-[11px] font-medium opacity-90">
          <Icon aria-hidden="true" className="size-3" />
          <span className="tnum">{formatDeltaCompact(delta.delta)}</span>
        </span>
      ) : null}
      <span className="sr-only">{title}</span>
    </span>
  );
}
