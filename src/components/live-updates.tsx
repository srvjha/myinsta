'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

const POLL_MS = 4_000;

/**
 * Keeps the open page current without a reload.
 *
 * Polls /api/live, a single cheap query, and calls `router.refresh()` only
 * when its fingerprint changes: a webhook arrived, a DM went out, an ingest
 * finished, a post published. The refresh re-renders server components in
 * place, so scroll position and anything typed into a form survive it.
 * Polling stops while the tab is hidden and catches up when it returns.
 */
export function LiveUpdates() {
  const router = useRouter();
  const last = useRef<string | null>(null);
  const [state, setState] = useState<'live' | 'paused' | 'offline'>('live');

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    async function check() {
      if (document.visibilityState !== 'visible') {
        setState('paused');
        return;
      }
      try {
        const res = await fetch('/api/live', { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const { version } = (await res.json()) as { version: string };
        if (last.current !== null && version !== last.current) router.refresh();
        last.current = version;
        setState('live');
      } catch {
        setState('offline');
      } finally {
        if (!stopped) timer = setTimeout(check, POLL_MS);
      }
    }

    function onVisible() {
      if (document.visibilityState !== 'visible') return;
      clearTimeout(timer);
      void check();
    }

    void check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [router]);

  const label = state === 'live' ? 'Live' : state === 'paused' ? 'Paused' : 'Reconnecting';
  return (
    <div
      role="status"
      aria-live="polite"
      title={
        state === 'live'
          ? 'This page updates on its own when new data arrives.'
          : 'Live updates resume when the tab is visible and the server is reachable.'
      }
      className="pointer-events-none fixed bottom-3 right-3 z-40 flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)]/90 px-2.5 py-1 text-[11px] text-[var(--fg-muted)] backdrop-blur"
    >
      <span
        aria-hidden
        className={
          'h-1.5 w-1.5 rounded-full ' +
          (state === 'live' ? 'animate-pulse bg-emerald-500' : state === 'paused' ? 'bg-zinc-400' : 'bg-amber-500')
        }
      />
      {label}
    </div>
  );
}
