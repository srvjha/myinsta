'use client';

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AXIS, ChartShell, TOOLTIP_STYLE } from './chart-shell';
import { Empty } from '@/components/ui/empty';

export type GrowthPoint = { t: number; label: string; followers: number | null };
export type PostMarker = { followers: number | null; label: string; id: string };

/**
 * Follower growth with post markers overlaid, so a spike is visually
 * attributable to a specific post rather than to a good week.
 */
export function FollowerGrowthChart({
  points,
  markers,
}: {
  points: GrowthPoint[];
  markers: PostMarker[];
}) {
  const usable = points.filter((p) => p.followers !== null);
  if (usable.length < 2) {
    return (
      <Empty title="Not enough follower history yet">
        The account snapshot runs once a day. This chart needs at least two days of collection
        before it can show a trend.
      </Empty>
    );
  }

  return (
    <ChartShell height={260} label="Follower count over time with post markers">
      <LineChart data={usable} margin={{ top: 12, right: 12, bottom: 4, left: -12 }}>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey="label"
          stroke={AXIS.stroke}
          tick={AXIS.tick}
          tickLine={false}
          minTickGap={28}
        />
        <YAxis
          stroke={AXIS.stroke}
          tick={AXIS.tick}
          tickLine={false}
          axisLine={false}
          domain={['dataMin - 2', 'dataMax + 2']}
          width={44}
        />
        <Tooltip {...TOOLTIP_STYLE} />
        <Line
          type="monotone"
          dataKey="followers"
          name="Followers"
          stroke="var(--accent)"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4 }}
          isAnimationActive={false}
        />
        {markers.map((marker) =>
          marker.followers === null ? null : (
            <ReferenceDot
              key={marker.id}
              x={marker.label}
              y={marker.followers}
              r={5}
              fill="var(--color-crimson)"
              stroke="var(--bg-raised)"
              strokeWidth={2}
            />
          ),
        )}
      </LineChart>
    </ChartShell>
  );
}
