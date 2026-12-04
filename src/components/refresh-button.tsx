'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Rate = { used: number; limit: number; remaining: number };

/**
 * Manual refresh.
 *
 * The scheduled ingest cannot reach a machine running on localhost, so until
 * this is deployed the button IS the collection mechanism. A plain click runs
 * a light refresh — the batched media list and the account snapshot, about
 * nine API calls. Shift-click forces the full run that re-reads every reel's
 * watch time, which costs roughly thirty.
 */
export function RefreshButton({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [rate, setRate] = useState<Rate | null>(null);
  const [failed, setFailed] = useState(false);

  async function refresh(full: boolean) {
    setBusy(true);
    setFailed(false);
    setMessage(full ? 'Full refresh — re-reading every reel…' : 'Refreshing…');

    const res = await fetch(`/api/ingest${full ? '?full=1' : ''}`, { method: 'POST' });
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      mediaSnapshotted?: number;
      accountSnapshotted?: boolean;
      rate?: Rate;
      errors?: unknown[];
    };

    setBusy(false);
    if (body.rate) setRate(body.rate);

    if (!res.ok) {
      setFailed(true);
      setMessage(body.error ?? 'Refresh failed.');
      return;
    }

    setMessage(
      `Updated ${body.mediaSnapshotted ?? 0} post${body.mediaSnapshotted === 1 ? '' : 's'}` +
        `${body.accountSnapshotted ? ' and the account' : ''}.` +
        (body.errors?.length ? ` ${body.errors.length} metric(s) unavailable.` : ''),
    );
    router.refresh();
  }

  return (
    <div className={cn('flex items-center gap-2', compact ? '' : 'flex-wrap')}>
      <Button
        variant="secondary"
        size="sm"
        disabled={busy}
        title="Click to refresh. Shift-click for a full re-read of every reel."
        onClick={(e) => refresh(e.shiftKey)}
      >
        <RefreshCw aria-hidden="true" className={cn(busy && 'animate-spin')} />
        {busy ? 'Refreshing…' : 'Refresh'}
      </Button>

      <p
        aria-live="polite"
        className={cn('text-xs', failed ? 'text-[var(--bad)]' : 'text-[var(--fg-subtle)]')}
      >
        {message}
        {rate ? (
          <span className="tnum">
            {message ? ' · ' : ''}
            {rate.remaining}/{rate.limit} API calls left this hour
          </span>
        ) : null}
      </p>
    </div>
  );
}
