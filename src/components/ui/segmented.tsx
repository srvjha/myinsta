'use client';

import { cn } from '@/lib/utils';

export type SegmentOption<T extends string> = {
  value: T;
  label: string;
  count?: number;
  /** Draws the count in the warning colour, for "needs attention". */
  alert?: boolean;
};

/**
 * Pill-shaped tabs for filtering one list. A radiogroup, because exactly one
 * option is selected and arrow keys should move between them.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  label: string;
  className?: string;
}) {
  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const i = options.findIndex((o) => o.value === value);
    const next = options[(i + (e.key === 'ArrowRight' ? 1 : -1) + options.length) % options.length];
    onChange(next.value);
    const el = e.currentTarget.querySelector<HTMLButtonElement>(`[data-value="${next.value}"]`);
    el?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn(
        'inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-[var(--border)] bg-[var(--bg-sunken)] p-1',
        className,
      )}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            data-value={option.value}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn(
              'flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm whitespace-nowrap',
              'transition-[background-color,color] duration-150',
              'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]',
              selected
                ? 'bg-[var(--bg-raised)] font-semibold text-[var(--fg)] shadow-[var(--shadow-card)] ring-1 ring-[var(--border)]'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg)]',
            )}
          >
            {option.label}
            {option.count !== undefined ? (
              <span
                className={cn(
                  'tnum',
                  option.alert && option.count > 0
                    ? 'font-semibold text-[var(--warn)]'
                    : 'text-[var(--fg-subtle)]',
                )}
              >
                {option.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
