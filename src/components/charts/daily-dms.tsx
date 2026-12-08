'use client';

import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS, ChartShell, TOOLTIP_STYLE } from './chart-shell';
import type { DailyPoint } from '@/lib/automations/stats';

function short(day: string) {
  const d = new Date(`${day}T00:00:00Z`);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/**
 * DMs sent per day, with the taps that came from them drawn inside each bar.
 * Bars rather than a line: a day with no DMs is a real zero, not a gap.
 */
export function DailyDms({ points, height = 220 }: { points: DailyPoint[]; height?: number }) {
  const data = points.map((p) => ({ ...p, label: short(p.day), untapped: Math.max(0, p.sent - p.taps) }));
  return (
    <ChartShell height={height} label="DMs sent per day, last 30 days, with taps">
      <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -22 }} barCategoryGap="22%">
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="label" {...AXIS} tickLine={false} minTickGap={24} />
        <YAxis {...AXIS} tickLine={false} axisLine={false} allowDecimals={false} width={44} />
        <Tooltip
          {...TOOLTIP_STYLE}
          cursor={{ fill: 'var(--flat-soft)' }}
          formatter={(value, name) => [value, name === 'taps' ? 'Tapped' : 'Sent, not tapped']}
        />
        <Bar dataKey="taps" stackId="a" fill="var(--on)" radius={[0, 0, 2, 2]} />
        <Bar dataKey="untapped" stackId="a" fill="var(--border-strong)" radius={[3, 3, 0, 0]} />
      </BarChart>
    </ChartShell>
  );
}
