import type * as React from 'react';
import { cn } from '@/lib/utils';

/** Title, one line of explanation, and the page's main actions on the right. */
export function PageHeader({
  title,
  description,
  actions,
  before,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  /** A back link or breadcrumb above the title. */
  before?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn('flex flex-col gap-2', className)}>
      {before}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-[1.75rem]">
            {title}
          </h1>
          {description ? (
            <p className="mt-1 max-w-prose text-sm leading-relaxed text-[var(--fg-muted)]">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}
