'use client';

import { Line, LineChart, Tooltip, YAxis } from 'recharts';
import { ChartShell, TOOLTIP_STYLE } from './chart-shell';

export type TrendPoint = { label: string; value: number | null };

/** Small trend line for a funnel step. No axes — the number carries it. */
export function TrendLine({
  points,
  tone = 'accent',
  ariaLabel,
}: {
  points: TrendPoint[];
  tone?: 'accent' | 'muted';
  ariaLabel: string;
}) {
  const usable = points.filter((p) => p.value !== null);
  // Two points draw a straight line, which reads as a rendering fault rather
  // than data. Below four, say nothing.
  if (usable.length < 4) {
    return (
      <p className="h-10 text-xs text-[var(--fg-subtle)]">
        Trend fills in after four daily snapshots.
      </p>
    );
  }

  return (
    <ChartShell height={40} label={ariaLabel}>
      <LineChart data={usable} margin={{ top: 4, right: 2, bottom: 2, left: 2 }}>
        <YAxis hide domain={['dataMin', 'dataMax']} />
        <Tooltip {...TOOLTIP_STYLE} />
        <Line
          type="monotone"
          dataKey="value"
          name={ariaLabel}
          stroke={tone === 'accent' ? 'var(--accent)' : 'var(--fg-subtle)'}
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ChartShell>
  );
}
