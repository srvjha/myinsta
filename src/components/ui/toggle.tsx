'use client';

import { cn } from '@/lib/utils';

/**
 * An on/off switch.
 *
 * `role="switch"` rather than a styled checkbox: the thing being toggled here
 * is usually "start messaging real people", and a screen reader should say
 * "on" or "off" rather than "checked".
 */
export function Toggle({
  checked,
  onChange,
  label,
  disabled,
  size = 'md',
  className,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const small = size === 'sm';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative shrink-0 rounded-full border transition-colors duration-150',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
        'disabled:pointer-events-none disabled:opacity-50',
        small ? 'h-5 w-9' : 'h-6 w-11',
        checked
          ? 'border-transparent bg-[var(--accent)]'
          : 'border-[var(--border-strong)] bg-[var(--bg-sunken)]',
        className,
      )}
    >
      <span
        className={cn(
          'absolute top-1/2 block -translate-y-1/2 rounded-full transition-[left] duration-150',
          small ? 'size-3.5' : 'size-4.5',
          checked ? 'bg-[var(--accent-fg)]' : 'bg-[var(--fg-subtle)]',
        )}
        style={{ left: checked ? (small ? '1.125rem' : '1.5rem') : '0.1875rem' }}
      />
    </button>
  );
}
