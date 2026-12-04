import * as React from 'react';
import { cn } from '@/lib/utils';

export function Card({ className, ...props }: React.ComponentProps<'section'>) {
  return <section className={cn('card', className)} {...props} />;
}

export function CardHeader({
  title,
  description,
  action,
  as: As = 'h2',
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  as?: 'h2' | 'h3';
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] px-4 py-3',
        className,
      )}
    >
      <div className="min-w-0">
        <As className="text-sm font-semibold text-[var(--fg)]">{title}</As>
        {description ? (
          <p className="mt-0.5 text-xs leading-relaxed text-[var(--fg-muted)]">{description}</p>
        ) : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
    </div>
  );
}

export function CardBody({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('px-4 py-3.5', className)} {...props} />;
}
