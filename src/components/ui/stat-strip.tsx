import type * as React from 'react';
import { cn } from '@/lib/utils';

export type StripItem = {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: 'neutral' | 'good' | 'warn' | 'bad';
};

const TONE = {
  neutral: 'text-[var(--fg)]',
  good: 'text-[var(--good)]',
  warn: 'text-[var(--warn)]',
  bad: 'text-[var(--bad)]',
};

/**
 * A row of headline numbers divided by hairlines, without a box around each.
 * Wraps to two columns on a phone, where the dividers turn horizontal.
 */
export function StatStrip({ items, className }: { items: StripItem[]; className?: string }) {
  return (
    <dl
      className={cn(
        'grid grid-cols-2 gap-y-4 sm:grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))]',
        className,
      )}
    >
      {items.map((item, i) => (
        <div
          key={item.label}
          className={cn(
            'flex min-w-0 flex-col gap-1 pr-4',
            i > 0 && 'sm:border-l sm:border-[var(--border)] sm:pl-5',
            i % 2 === 1 && 'max-sm:border-l max-sm:border-[var(--border)] max-sm:pl-4',
          )}
        >
          <dt className="text-sm text-[var(--fg-muted)]">{item.label}</dt>
          <dd className={cn('tnum text-[1.75rem] leading-none font-semibold tracking-tight', TONE[item.tone ?? 'neutral'])}>
            {item.value}
          </dd>
          {item.hint ? <dd className="text-xs text-[var(--fg-subtle)]">{item.hint}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
