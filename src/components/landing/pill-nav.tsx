'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ThemeToggle } from '@/components/theme-toggle';
import { cn } from '@/lib/utils';

const SECTIONS = [
  { href: '#diagnosis', label: 'Diagnosis' },
  { href: '#what-it-does', label: 'What It Does' },
  { href: '#limits', label: 'Limits' },
] as const;

/** Floating pill nav. Gains a border once the hero scrolls under it. */
export function PillNav() {
  const [lifted, setLifted] = useState(false);

  useEffect(() => {
    // Read scroll position from the event, never during render.
    const onScroll = () => setLifted(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="pointer-events-none sticky top-0 z-40 flex justify-center px-4 pt-4">
      <nav
        aria-label="Main"
        className={cn(
          'pointer-events-auto flex w-full max-w-4xl items-center gap-2 rounded-full px-3 py-2',
          'transition-[background-color,border-color,box-shadow] duration-200',
          lifted
            ? 'border border-[var(--border)] bg-[var(--bg-raised)]/90 shadow-[var(--shadow-card)] backdrop-blur'
            : 'border border-transparent',
        )}
      >
        <Link
          href="/welcome"
          className="flex shrink-0 items-center gap-1.5 rounded-full px-2 text-sm font-bold tracking-tight"
          translate="no"
        >
          <Image src="/logo.png" alt="" width={24} height={24} className="size-6" />
          myinsta<span className="text-[var(--fg-subtle)]">.</span>
        </Link>

        <div className="mx-auto hidden items-center gap-1 md:flex">
          {SECTIONS.map((section) => (
            <a
              key={section.href}
              href={section.href}
              className="rounded-full px-3 py-1.5 text-sm text-[var(--fg-muted)] transition-colors duration-150 hover:bg-[var(--bg-sunken)] hover:text-[var(--fg)]"
            >
              {section.label}
            </a>
          ))}
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-2 md:ml-0">
          <ThemeToggle />
          <Link
            href="/login"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 text-sm font-semibold whitespace-nowrap text-[var(--accent-fg)] transition-[filter] duration-150 hover:brightness-110"
          >
            Open Dashboard
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
        </div>
      </nav>
    </div>
  );
}
