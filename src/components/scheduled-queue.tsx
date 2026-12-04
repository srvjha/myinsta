'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CalendarClock, ExternalLink, Loader2, Send, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import type { ScheduledPost } from '@/lib/db/schema';
import { cn, formatDateTime, truncate } from '@/lib/utils';

const TONE: Record<string, 'good' | 'neutral' | 'warn' | 'bad' | 'accent'> = {
  published: 'good',
  scheduled: 'accent',
  draft: 'neutral',
  uploading: 'warn',
  processing: 'warn',
  failed: 'bad',
  cancelled: 'neutral',
};

/**
 * What is actually queued.
 *
 * Instagram has no scheduling API, so a scheduled post never appears in
 * Instagram's own scheduler — this list is the only place it exists. Without
 * it, "I pressed Schedule" and "it is going to publish" were two different
 * facts with nothing on screen to tell them apart.
 */
export function ScheduledQueue({
  posts,
  timeZone,
  schedulerRunning,
}: {
  posts: ScheduledPost[];
  timeZone: string;
  schedulerRunning: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);

  async function act(id: number, method: 'DELETE' | 'PUT') {
    setBusy(id);
    setError(null);
    const res = await fetch(`/api/schedule?id=${id}`, { method });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(null);
    setConfirming(null);
    if (!res.ok) {
      setError(body.error ?? 'That did not work.');
      return;
    }
    router.refresh();
  }

  const pending = posts.filter((p) => p.status === 'scheduled' || p.status === 'draft');

  return (
    <Card>
      <CardHeader
        title="Queue"
        description="Instagram has no scheduling API, so nothing you schedule here shows up in Instagram's own scheduler. This list is where it lives."
        as="h2"
        action={
          <Badge tone={schedulerRunning ? 'good' : 'warn'}>
            {schedulerRunning ? 'timer running' : 'timer off'}
          </Badge>
        }
      />
      <CardBody className="flex flex-col gap-3">
        {pending.length > 0 ? (
          <p
            className={cn(
              'rounded-lg border-l-4 px-3 py-2 text-xs leading-relaxed',
              schedulerRunning
                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                : 'border-[var(--warn)] bg-[var(--warn-soft)]',
            )}
          >
            {schedulerRunning
              ? 'The app fires the queue once a minute while it is open. Close it before the scheduled time and the post waits — it goes out the next time you open the app, not at the time you picked.'
              : 'Nothing is watching the queue. Start the app with ENABLE_LOCAL_SCHEDULER unset, or publish by hand below.'}
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm text-[var(--bad)]">
            {error}
          </p>
        ) : null}

        {posts.length === 0 ? (
          <p className="text-sm text-[var(--fg-muted)]">Nothing queued.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {posts.map((post) => (
              <li
                key={post.id}
                className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border)] px-3 py-2"
              >
                {post.coverPath && post.captionJobId ? (
                  <img
                    src={`/api/captions/cover?job=${encodeURIComponent(post.captionJobId)}&file=${encodeURIComponent(post.coverPath)}`}
                    alt="Cover"
                    width={27}
                    height={48}
                    loading="lazy"
                    className="h-12 w-[27px] shrink-0 rounded-md border border-[var(--border)] bg-[var(--bg-sunken)] object-cover"
                  />
                ) : null}

                <Badge tone={TONE[post.status] ?? 'neutral'}>{post.status}</Badge>

                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm">{truncate(post.caption, 70)}</span>
                  <span className="text-xs text-[var(--fg-subtle)]">
                    {post.scheduledFor ? (
                      <>
                        <CalendarClock aria-hidden="true" className="mr-1 inline size-3" />
                        {formatDateTime(post.scheduledFor, timeZone)}
                      </>
                    ) : (
                      'No time set — a draft never fires.'
                    )}
                    {post.error ? ` · ${truncate(post.error, 80)}` : ''}
                  </span>
                </span>

                {post.permalink ? (
                  <Button variant="ghost" size="sm" asChild>
                    <a href={post.permalink} target="_blank" rel="noreferrer noopener">
                      <ExternalLink aria-hidden="true" />
                      View
                    </a>
                  </Button>
                ) : null}

                {post.status === 'scheduled' || post.status === 'draft' ? (
                  confirming === post.id ? (
                    <span className="flex items-center gap-2">
                      <span className="text-xs text-[var(--fg-muted)]">Publish now?</span>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={busy === post.id}
                        onClick={() => act(post.id, 'PUT')}
                      >
                        {busy === post.id ? (
                          <Loader2 aria-hidden="true" className="animate-spin" />
                        ) : null}
                        Yes, publish
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setConfirming(null)}>
                        Cancel
                      </Button>
                    </span>
                  ) : (
                    <>
                      <Button variant="secondary" size="sm" onClick={() => setConfirming(post.id)}>
                        <Send aria-hidden="true" />
                        Publish now
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-[var(--bad)]"
                        disabled={busy === post.id}
                        onClick={() => act(post.id, 'DELETE')}
                      >
                        <X aria-hidden="true" />
                        Remove
                      </Button>
                    </>
                  )
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
