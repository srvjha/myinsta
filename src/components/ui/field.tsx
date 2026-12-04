import * as React from 'react';
import { cn } from '@/lib/utils';

const inputBase =
  'w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-raised)] px-3 py-2 ' +
  'text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] ' +
  'transition-[border-color,box-shadow] duration-150 ' +
  'focus-visible:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-1 ' +
  'focus-visible:outline-[var(--accent)] disabled:opacity-60';

export function Label({ className, ...props }: React.ComponentProps<'label'>) {
  return (
    <label
      className={cn(
        'block cursor-pointer text-xs font-semibold tracking-wide text-[var(--fg-muted)] uppercase',
        className,
      )}
      {...props}
    />
  );
}

export function Input({ className, ...props }: React.ComponentProps<'input'>) {
  return <input className={cn(inputBase, className)} {...props} />;
}

export function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return <textarea className={cn(inputBase, 'min-h-24 resize-y leading-relaxed', className)} {...props} />;
}

export function Select({ className, children, ...props }: React.ComponentProps<'select'>) {
  return (
    <select className={cn(inputBase, 'cursor-pointer pr-8', className)} {...props}>
      {children}
    </select>
  );
}

/** Label + control + inline error, wired together so the label is clickable. */
export function Field({
  id,
  label,
  hint,
  error,
  children,
  className,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string | null;
  children: React.ReactNode;
  className?: string;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error ? (
        <p id={hintId} className="text-xs text-[var(--fg-subtle)]">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-xs font-medium text-[var(--bad)]" aria-live="polite">
          {error}
        </p>
      ) : null}
    </div>
  );
}
