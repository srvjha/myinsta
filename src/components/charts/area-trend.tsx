'use client';

import {
  Area,
  AreaChart,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AXIS, ChartShell, TOOLTIP_STYLE } from './chart-shell';
import { Empty } from '@/components/ui/empty';
import { formatCompact } from '@/lib/utils';

export type AreaPoint = { label: string; value: number | null };

/**
 * Filled trend with a real axis. Two points make a straight line that looks
 * like a rendering bug rather than data, so below four this refuses to draw
 * and says what it is waiting for instead.
 */
export function AreaTrend({
  points,
  label,
  height = 240,
  colour = 'var(--accent)',
  format = 'count',
  emptyHint,
}: {
  points: AreaPoint[];
  label: string;
  height?: number;
  colour?: string;
  format?: 'count' | 'percent';
  emptyHint?: string;
}) {
  const usable = points.filter((p) => p.value !== null);

  if (usable.length < 4) {
    return (
      <Empty title={`${label} needs more history`}>
        {emptyHint ??
          `A trend line from ${usable.length} point${usable.length === 1 ? '' : 's'} is a straight line, not a trend. The account snapshot runs once a day, so this fills in over the first week.`}
      </Empty>
    );
  }

  const gradientId = `grad-${label.replace(/\W/g, '')}`;
  const tickFormatter = (value: number) =>
    format === 'percent' ? `${(value * 100).toFixed(0)}%` : formatCompact(value);

  return (
    <ChartShell height={height} label={label}>
      <AreaChart data={usable} margin={{ top: 10, right: 8, bottom: 0, left: -18 }}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={colour} stopOpacity={0.35} />
            <stop offset="100%" stopColor={colour} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey="label"
          stroke={AXIS.stroke}
          tick={AXIS.tick}
          tickLine={false}
          axisLine={false}
          minTickGap={32}
        />
        <YAxis
          stroke={AXIS.stroke}
          tick={AXIS.tick}
          tickLine={false}
          axisLine={false}
          width={52}
          tickFormatter={tickFormatter}
        />
        <Tooltip
          {...TOOLTIP_STYLE}
          formatter={(value) => [tickFormatter(Number(value)), label] as [string, string]}
        />
        <Area
          type="monotone"
          dataKey="value"
          name={label}
          stroke={colour}
          strokeWidth={2}
          fill={`url(#${gradientId})`}
          dot={false}
          activeDot={{ r: 4 }}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartShell>
  );
}
