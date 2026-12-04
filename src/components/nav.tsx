'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  LayoutDashboard,
  MessageSquareReply,
  PenLine,
  Settings,
} from 'lucide-react';
import { useSidebarCollapsed } from '@/components/sidebar';
import { cn } from '@/lib/utils';

const LINKS = [
  { href: '/', label: 'Dashboard', Icon: LayoutDashboard },
  { href: '/create', label: 'Create', Icon: PenLine },
  { href: '/posts', label: 'Post Explorer', Icon: BarChart3 },
  { href: '/automations', label: 'Automations', Icon: MessageSquareReply },
  { href: '/settings', label: 'Settings', Icon: Settings },
] as const;

export function Nav({
  untaggedCount,
  orientation = 'vertical',
}: {
  untaggedCount: number;
  orientation?: 'vertical' | 'horizontal';
}) {
  const pathname = usePathname();
  const horizontal = orientation === 'horizontal';
  const collapsed = useSidebarCollapsed() && !horizontal;

  return (
    <nav
      aria-label={horizontal ? 'Main, compact' : 'Main'}
      className={cn('flex gap-0.5', horizontal ? 'flex-row' : 'flex-col')}
    >
      {LINKS.map(({ href, label, Icon }) => {
        const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
        // Untagged posts are excluded from every comparison, so the count
        // rides on Post Explorer, where they get tagged.
        const showNudge = href === '/posts' && untaggedCount > 0;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            title={collapsed ? label : undefined}
            aria-label={collapsed ? label : undefined}
            className={cn(
              'relative',
              collapsed && 'justify-center',
              'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium',
              'transition-[background-color,color] duration-150',
              horizontal && 'shrink-0',
              active
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--fg-muted)] hover:bg-[var(--bg-sunken)] hover:text-[var(--fg)]',
            )}
          >
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            {collapsed ? null : <span className="min-w-0 truncate">{label}</span>}
            {showNudge && collapsed ? (
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-[var(--warn)]"
              />
            ) : showNudge ? (
              <span
                title={`${untaggedCount} posts not tagged yet`}
                className="tnum ml-auto shrink-0 rounded-md bg-[var(--warn-soft)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--warn)]"
              >
                {untaggedCount}
                <span className="sr-only"> posts not tagged yet</span>
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
