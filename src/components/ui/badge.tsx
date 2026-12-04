import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ' +
    'whitespace-nowrap tabular-nums',
  {
    variants: {
      tone: {
        neutral: 'bg-[var(--flat-soft)] text-[var(--fg-muted)]',
        accent: 'bg-[var(--accent-soft)] text-[var(--accent)]',
        good: 'bg-[var(--good-soft)] text-[var(--good)]',
        warn: 'bg-[var(--warn-soft)] text-[var(--warn)]',
        bad: 'bg-[var(--bad-soft)] text-[var(--bad)]',
        outline: 'border border-[var(--border-strong)] text-[var(--fg-muted)]',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

export function Badge({
  className,
  tone,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
