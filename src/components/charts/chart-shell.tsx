'use client';

import { ResponsiveContainer } from 'recharts';
import { cn } from '@/lib/utils';

/**
 * Recharts needs a measured box. This keeps the height in CSS so charts
 * never read layout during render.
 */
export function ChartShell({
  height = 240,
  label,
  children,
  className,
}: {
  height?: number;
  label: string;
  children: React.ReactElement;
  className?: string;
}) {
  return (
    <figure className={cn('m-0', className)} style={{ height }}>
      <figcaption className="sr-only">{label}</figcaption>
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </figure>
  );
}

export const AXIS = {
  stroke: 'var(--border-strong)',
  tick: { fill: 'var(--fg-subtle)', fontSize: 11 },
} as const;

export const TOOLTIP_STYLE = {
  contentStyle: {
    backgroundColor: 'var(--bg-raised)',
    border: '1px solid var(--border-strong)',
    borderRadius: 10,
    fontSize: 12,
    color: 'var(--fg)',
    boxShadow: 'var(--shadow-card)',
  },
  labelStyle: { color: 'var(--fg-muted)', fontWeight: 600 },
  itemStyle: { color: 'var(--fg)' },
} as const;
