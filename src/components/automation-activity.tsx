'use client';

import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Segmented } from '@/components/ui/segmented';
import type { DmSend } from '@/lib/db/schema';
import { formatDateTime, formatRelative, truncate } from '@/lib/utils';

const STATUS: Record<string, { label: string; tone: 'good' | 'neutral' | 'warn' | 'bad'; why: string }> = {
  sent: { label: 'Sent', tone: 'good', why: '' },
  'dry-run': { label: 'Test', tone: 'neutral', why: 'Test mode: matched, nothing was sent.' },
  'skipped-cap': { label: 'Daily cap', tone: 'warn', why: 'The daily limit was reached, so this one waited.' },
  'skipped-window': {
    label: 'Too old',
    tone: 'warn',
    why: 'The comment was older than the 7 days Instagram allows for a private reply.',
  },
  failed: { label: 'Failed', tone: 'bad', why: '' },
};

const STAGE: Record<string, string> = {
  opening: 'Opening message',
  dm: 'DM',
  'follow-up': 'Follow-up',
};

const PAGE = 25;

type Filter = 'all' | 'sent' | 'tapped' | 'failed' | 'other';

/** The rule's own send log, newest first, filterable by outcome. */
export function AutomationActivity({ sends }: { sends: DmSend[] }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [shown, setShown] = useState(PAGE);

  const counts = useMemo(() => {
    const c = { all: sends.length, sent: 0, tapped: 0, failed: 0, other: 0 };
    for (const s of sends) {
      if (s.status === 'sent') c.sent += 1;
      else if (s.status === 'failed') c.failed += 1;
      else c.other += 1;
      if (s.tappedAt) c.tapped += 1;
    }
    return c;
  }, [sends]);

  const visible = sends.filter((s) => {
    if (filter === 'sent') return s.status === 'sent';
    if (filter === 'tapped') return Boolean(s.tappedAt);
    if (filter === 'failed') return s.status === 'failed';
    if (filter === 'other') return s.status !== 'sent' && s.status !== 'failed';
    return true;
  });

  if (sends.length === 0) {
    return (
      <p className="px-4 py-6 text-sm text-[var(--fg-muted)]">
        Nothing yet. Every comment this automation matches shows up here, including the ones it
        deliberately did not answer.
      </p>
    );
  }

  return (
    <div className="flex flex-col">
      <div className="px-4 pt-3 pb-1">
        <Segmented
          label="Filter activity"
          value={filter}
          onChange={(next) => {
            setFilter(next);
            setShown(PAGE);
          }}
          options={[
            { value: 'all', label: 'All', count: counts.all },
            { value: 'sent', label: 'Sent', count: counts.sent },
            { value: 'tapped', label: 'Tapped', count: counts.tapped },
            { value: 'failed', label: 'Failed', count: counts.failed, alert: true },
            { value: 'other', label: 'Skipped or test', count: counts.other },
          ]}
        />
      </div>
      {visible.length === 0 ? (
        <p className="px-4 py-6 text-sm text-[var(--fg-muted)]">Nothing in this view.</p>
      ) : (
        <ol className="divide-y divide-[var(--border)]">
          {visible.slice(0, shown).map((send) => {
            const status = STATUS[send.status] ?? { label: send.status, tone: 'neutral' as const, why: '' };
            const reason = send.status === 'failed' ? send.error : status.why;
            return (
              <li key={send.id} className="flex items-start gap-3 px-4 py-3">
                <Badge tone={status.tone} className="mt-0.5 w-16 justify-center">
                  {status.label}
                </Badge>
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <span className="font-semibold">
                      {send.commenterUsername ? `@${send.commenterUsername}` : 'Someone'}
                    </span>{' '}
                    <span className="text-[var(--fg-muted)]">
                      {send.commentText ? `“${truncate(send.commentText, 80)}”` : ''}
                    </span>
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[var(--fg-subtle)]">
                    <span>{STAGE[send.stage] ?? send.stage}</span>
                    {send.tappedAt ? <Badge tone="accent">Tapped</Badge> : null}
                    {send.repliedAt ? <Badge tone="good">Replied</Badge> : null}
                    {send.followedUpAt ? <Badge tone="neutral">Followed up</Badge> : null}
                    {send.publicReplied ? <Badge tone="neutral">Public reply</Badge> : null}
                  </p>
                  {reason ? (
                    <p
                      className={
                        'mt-1 text-xs leading-relaxed ' +
                        (send.status === 'failed' ? 'text-[var(--bad)]' : 'text-[var(--fg-muted)]')
                      }
                    >
                      {reason}
                    </p>
                  ) : null}
                </div>
                <time
                  dateTime={send.createdAt ? new Date(send.createdAt).toISOString() : undefined}
                  title={formatDateTime(send.createdAt)}
                  className="shrink-0 text-xs whitespace-nowrap text-[var(--fg-subtle)]"
                  suppressHydrationWarning
                >
                  {formatRelative(send.createdAt)}
                </time>
              </li>
            );
          })}
        </ol>
      )}
      {visible.length > shown ? (
        <div className="border-t border-[var(--border)] px-4 py-3">
          <button
            type="button"
            onClick={() => setShown((n) => n + PAGE * 2)}
            className="text-sm font-medium text-[var(--fg-muted)] underline underline-offset-4 hover:text-[var(--fg)]"
          >
            Show more ({visible.length - shown} older)
          </button>
        </div>
      ) : null}
    </div>
  );
}
