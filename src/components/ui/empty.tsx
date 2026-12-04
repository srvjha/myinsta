import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Empty states are the default state of this app for its first few weeks, so
 * they say what to do next rather than just reporting absence.
 */
export function Empty({
  title,
  children,
  action,
  className,
}: {
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-start gap-2 rounded-lg border border-dashed border-[var(--border-strong)] px-4 py-6',
        className,
      )}
    >
      <p className="text-sm font-semibold text-[var(--fg)]">{title}</p>
      {children ? (
        <div className="max-w-prose text-sm leading-relaxed text-[var(--fg-muted)]">{children}</div>
      ) : null}
      {action ? <div className="mt-1 flex gap-2">{action}</div> : null}
    </div>
  );
}
