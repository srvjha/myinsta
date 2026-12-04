import { cn, formatCompact, formatPercent } from '@/lib/utils';

export type RankRow = {
  label: string;
  /** Drives the bar width, normalised against the largest row. */
  value: number | null;
  /** Shown at the right, unformatted. */
  meta?: string;
  count?: number;
};

/**
 * Horizontal ranked bars. CSS widths rather than a chart library: there is no
 * axis to draw, the labels are the axis, and a div scales better than an SVG
 * for twenty rows.
 */
export function RankBars({
  rows,
  format = 'percent',
  colour = 'var(--accent)',
  emptyLabel = 'Nothing to rank yet.',
}: {
  rows: RankRow[];
  format?: 'percent' | 'count';
  colour?: string;
  emptyLabel?: string;
}) {
  const usable = rows.filter((r) => r.value !== null);
  if (usable.length === 0) {
    return <p className="text-sm text-[var(--fg-muted)]">{emptyLabel}</p>;
  }

  const max = Math.max(...usable.map((r) => r.value ?? 0));

  return (
    <ul className="flex flex-col gap-2.5">
      {usable.map((row) => {
        const width = max > 0 ? Math.max(2, ((row.value ?? 0) / max) * 100) : 0;
        return (
          <li key={row.label} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3">
              <span className="flex min-w-0 items-baseline gap-1.5">
                <span className="truncate text-sm font-medium">{row.label}</span>
                {row.count !== undefined ? (
                  <span className="tnum shrink-0 text-xs text-[var(--fg-subtle)]">
                    ×{row.count}
                  </span>
                ) : null}
              </span>
              <span className="flex shrink-0 items-baseline gap-2.5">
                {row.meta ? (
                  <span className="tnum text-xs text-[var(--fg-subtle)]">{row.meta}</span>
                ) : null}
                <span className="tnum text-sm font-semibold">
                  {format === 'percent'
                    ? formatPercent(row.value, 2)
                    : formatCompact(row.value)}
                </span>
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--flat-soft)]">
              <div
                className={cn('h-full rounded-full')}
                style={{ width: `${width}%`, backgroundColor: colour }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
