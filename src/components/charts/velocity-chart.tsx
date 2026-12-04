'use client';

import { CartesianGrid, Legend, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS, ChartShell, TOOLTIP_STYLE } from './chart-shell';
import { Empty } from '@/components/ui/empty';

export type VelocityRow = { hours: number; views: number | null; median: number | null };

/**
 * Views against hours since posting, overlaid with the account's median
 * curve. Early expansion is the signal; the absolute number is not.
 */
export function VelocityChart({ rows }: { rows: VelocityRow[] }) {
  const usable = rows.filter((r) => r.views !== null || r.median !== null);
  if (usable.length === 0) {
    return (
      <Empty title="No velocity data yet">
        Velocity needs snapshots at the 1h, 6h, 24h and 72h checkpoints. The ingest job collects
        them automatically for posts published after it was set up.
      </Empty>
    );
  }

  return (
    <ChartShell height={260} label="Views by hours since posting, against the account median">
      <LineChart data={usable} margin={{ top: 12, right: 12, bottom: 4, left: -12 }}>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey="hours"
          type="number"
          scale="log"
          domain={[1, 'dataMax']}
          ticks={[1, 6, 24, 72]}
          tickFormatter={(h: number) => `${h}h`}
          stroke={AXIS.stroke}
          tick={AXIS.tick}
          tickLine={false}
        />
        <YAxis stroke={AXIS.stroke} tick={AXIS.tick} tickLine={false} axisLine={false} width={48} />
        <Tooltip {...TOOLTIP_STYLE} labelFormatter={(h) => `${h} hours after posting`} />
        <Legend wrapperStyle={{ fontSize: 12, color: 'var(--fg-muted)' }} />
        <Line
          type="monotone"
          dataKey="views"
          name="This post"
          stroke="var(--accent)"
          strokeWidth={2.5}
          dot={{ r: 3 }}
          connectNulls
          isAnimationActive={false}
        />
        <Line
          type="monotone"
          dataKey="median"
          name="Account median"
          stroke="var(--fg-subtle)"
          strokeWidth={1.5}
          strokeDasharray="5 4"
          dot={false}
          connectNulls
          isAnimationActive={false}
        />
      </LineChart>
    </ChartShell>
  );
}
