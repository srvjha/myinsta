'use client';

import { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';

type Mode = 'light' | 'dark' | 'system';
const STORAGE_KEY = 'myinsta-theme';

const OPTIONS: { mode: Mode; label: string; Icon: typeof Sun }[] = [
  { mode: 'light', label: 'Light', Icon: Sun },
  { mode: 'dark', label: 'Dark', Icon: Moon },
  { mode: 'system', label: 'System', Icon: Monitor },
];

function apply(mode: Mode) {
  const root = document.documentElement;
  if (mode === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', mode);
}

export function ThemeToggle() {
  // A per-viewer convenience, so localStorage is the right home for it.
  const [mode, setMode] = useState<Mode>('system');

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY) as Mode | null;
      if (stored === 'light' || stored === 'dark' || stored === 'system') setMode(stored);
    } catch {
      /* private window or blocked storage — system default is fine */
    }
  }, []);

  function choose(next: Mode) {
    setMode(next);
    apply(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  }

  return (
    <div
      role="group"
      aria-label="Colour theme"
      className="flex gap-0.5 rounded-lg border border-[var(--border)] p-0.5"
    >
      {OPTIONS.map(({ mode: option, label, Icon }) => (
        <button
          key={option}
          type="button"
          aria-label={label}
          aria-pressed={mode === option}
          onClick={() => choose(option)}
          className={cn(
            'flex size-7 items-center justify-center rounded-md',
            'transition-[background-color,color] duration-150',
            mode === option
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'text-[var(--fg-subtle)] hover:bg-[var(--bg-sunken)] hover:text-[var(--fg)]',
          )}
        >
          <Icon aria-hidden="true" className="size-3.5" />
        </button>
      ))}
    </div>
  );
}

/** Applies the stored theme before paint so dark mode never flashes white. */
export const themeScript = `
(function(){try{var m=localStorage.getItem('${STORAGE_KEY}');
if(m==='light'||m==='dark'){document.documentElement.setAttribute('data-theme',m);}}catch(e){}})();
`;
