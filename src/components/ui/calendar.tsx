'use client';

import { DayPicker } from 'react-day-picker';
import 'react-day-picker/style.css';
import { cn } from '@/lib/utils';

/**
 * Calendar, themed to the app's tokens.
 *
 * react-day-picker ships its own stylesheet, so the overrides below are
 * scoped to its class names rather than restyling from scratch — it already
 * handles keyboard navigation, focus management and the ARIA grid, which is
 * the part worth not rewriting.
 */
export function Calendar({
  selected,
  onSelect,
  disabled,
  className,
}: {
  selected?: Date;
  onSelect: (date: Date | undefined) => void;
  disabled?: (date: Date) => boolean;
  className?: string;
}) {
  return (
    <DayPicker
      mode="single"
      selected={selected}
      onSelect={onSelect}
      disabled={disabled}
      showOutsideDays
      className={cn('rdp-myinsta', className)}
      styles={{
        root: { '--rdp-accent-color': 'var(--accent)' } as React.CSSProperties,
      }}
    />
  );
}
