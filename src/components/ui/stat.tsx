import type * as React from 'react';
import { cn } from '@/lib/utils';

export function Stat({
  label,
  value,
  hint,
  tone = 'neutral',
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: 'neutral' | 'good' | 'warn' | 'bad';
  className?: string;
}) {
  const toneClass = {
    neutral: 'text-[var(--fg)]',
    good: 'text-[var(--good)]',
    warn: 'text-[var(--warn)]',
    bad: 'text-[var(--bad)]',
  }[tone];

  return (
    <div className={cn('flex min-w-0 flex-col gap-0.5 px-3.5 py-3', className)}>
      <dt className="text-xs font-semibold tracking-wide text-[var(--fg-muted)] uppercase">
        {label}
      </dt>
      <dd className={cn('tnum text-xl font-bold break-words', toneClass)}>{value}</dd>
      {hint ? <p className="text-xs leading-relaxed text-[var(--fg-subtle)]">{hint}</p> : null}
    </div>
  );
}

export function StatGrid({ className, ...props }: React.ComponentProps<'dl'>) {
  return (
    <dl
      className={cn(
        'grid grid-cols-2 divide-x divide-y divide-[var(--border)] sm:grid-cols-3 lg:grid-cols-4',
        className,
      )}
      {...props}
    />
  );
}
