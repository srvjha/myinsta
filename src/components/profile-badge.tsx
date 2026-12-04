'use client';

import { useState } from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';

/**
 * The account this app is for.
 *
 * The avatar comes from our own cache rather than Instagram's CDN, because
 * that URL is signed and expires within hours. If it is missing or expired
 * the initials take over — an empty circle reads as a bug, initials read as
 * a state.
 */
export function ProfileBadge({
  username,
  name,
  initials,
  hasAvatar,
}: {
  username: string;
  name: string | null;
  initials: string;
  hasAvatar: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const showImage = hasAvatar && !failed;

  return (
    <Link href="/" className="flex min-w-0 items-center gap-2.5">
      <span
        className={cn(
          'flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full',
          'border border-[var(--border-strong)]',
          showImage ? 'bg-[var(--bg-sunken)]' : 'bg-[var(--accent-soft)]',
        )}
      >
        {showImage ? (
          <img
            src="/api/profile/avatar"
            alt=""
            width={36}
            height={36}
            className="size-full object-cover"
            onError={() => setFailed(true)}
          />
        ) : (
          <span className="text-xs font-bold text-[var(--accent)]">{initials}</span>
        )}
      </span>

      <span className="flex min-w-0 flex-col group-data-[collapsed=true]/sb:hidden">
        <span className="truncate text-sm font-bold tracking-tight">
          {name ?? 'myinsta'}
        </span>
        <span className="truncate text-xs text-[var(--fg-subtle)]" translate="no">
          @{username}
        </span>
      </span>
    </Link>
  );
}
