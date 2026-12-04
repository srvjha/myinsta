'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  FlaskConical,
  Loader2,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Empty } from '@/components/ui/empty';
import { Input } from '@/components/ui/field';
import { Stat, StatGrid } from '@/components/ui/stat';
import { Toggle } from '@/components/ui/toggle';
import type { DmAutomation, DmSend } from '@/lib/db/schema';
import type { AutomationStats } from '@/lib/automations/stats';
import { TRIGGERS, type TriggerType } from '@/lib/automations/kinds';
import { cn, formatPercent, formatRelative, truncate } from '@/lib/utils';

const STATUS_TONE: Record<string, 'good' | 'neutral' | 'warn' | 'bad'> = {
  sent: 'good',
  'dry-run': 'neutral',
  'skipped-cap': 'warn',
  'skipped-window': 'warn',
  failed: 'bad',
};

export type AutomationRow = DmAutomation & { stats: AutomationStats };

function ratio(part: number, whole: number): string {
  return whole > 0 ? formatPercent(part / whole, 0) : '—';
}

/**
 * The funnel, as a funnel.
 *
 * Four counts in a row reads as four unrelated numbers; four bars on one
 * scale shows where the drop is, which is the only reason to look. The scale
 * is the top stage, so the bars are comparable within a rule and deliberately
 * not across rules.
 */
function Funnel({ stats }: { stats: AutomationStats }) {
  const stages = [
    { label: 'Matched', value: stats.matched, rate: null as string | null },
    { label: 'Sent', value: stats.sent, rate: ratio(stats.sent, stats.matched) },
    { label: 'Tapped', value: stats.taps, rate: ratio(stats.taps, stats.sent) },
    { label: 'Replied', value: stats.replies, rate: ratio(stats.replies, stats.sent) },
  ];
  const top = Math.max(1, stats.matched);

  return (
    <dl className="flex flex-col gap-1.5">
      {stages.map((stage) => (
        <div key={stage.label} className="flex items-center gap-2">
          <dt className="w-16 shrink-0 text-xs text-[var(--fg-muted)]">{stage.label}</dt>
          <dd className="flex min-w-0 flex-1 items-center gap-2">
            <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--flat-soft)]">
              <span
                className="block h-full rounded-full bg-[var(--accent)]"
                style={{ width: `${Math.min(100, (stage.value / top) * 100)}%` }}
              />
            </span>
            <span className="tnum w-8 shrink-0 text-right text-xs font-semibold">{stage.value}</span>
            <span className="tnum w-10 shrink-0 text-right text-xs text-[var(--fg-subtle)]">
              {stage.rate ?? ''}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function AutomationList({
  automations,
  sends,
}: {
  automations: AutomationRow[];
  sends: DmSend[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<TriggerType | 'all'>('all');
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);

  const totals = useMemo(() => {
    const sum = automations.reduce(
      (acc, rule) => ({
        live: acc.live + (rule.active && !rule.dryRun ? 1 : 0),
        sent: acc.sent + rule.stats.sent,
        taps: acc.taps + rule.stats.taps,
        replies: acc.replies + rule.stats.replies,
      }),
      { live: 0, sent: 0, taps: 0, replies: 0 },
    );
    return sum;
  }, [automations]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return automations.filter((rule) => {
      if (filter !== 'all' && rule.triggerType !== filter) return false;
      if (!needle) return true;
      const hay = [rule.name, rule.keyword, ...(rule.keywords ?? []), rule.dmText]
        .join(' ')
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [automations, filter, query]);

  async function call(
    method: 'PATCH' | 'DELETE' | 'PUT',
    body?: unknown,
    query_ = '',
    key = 'x',
  ) {
    setBusy(key);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch(`/api/automations${query_}`, {
        method,
        ...(body
          ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
          : {}),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        delivered?: number;
        followUps?: number;
        errors?: string[];
        automations?: {
          matched: number;
          sent: number;
          dryRun: number;
          failed: number;
          errors: string[];
        }[];
      };

      if (!res.ok) {
        setError(payload.error ?? 'That did not work.');
        return null;
      }
      router.refresh();
      return payload;
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function test(id: number) {
    const payload = await call('PUT', undefined, `?id=${id}&dryRun=1`, `run-${id}`);
    if (!payload) return;
    const first = payload.automations?.[0];
    // A mailbox-level problem belongs to no single rule, so it would otherwise
    // vanish — and "missing scope" is exactly the failure worth seeing.
    const problem = first?.errors[0] ?? payload.errors?.[0];
    setNotice(
      first
        ? `${first.matched} comment(s) matched · ${first.dryRun} would have been sent · ${first.failed} failed` +
            (problem ? ` — ${problem}` : '')
        : (problem ?? 'Nothing matched.'),
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* The account-wide read, so the page answers "is any of this working?"
          before you open a single rule. */}
      <Card>
        <StatGrid className="sm:grid-cols-4 lg:grid-cols-4">
          <Stat label="Live" value={totals.live} hint={`of ${automations.length} rules`} />
          <Stat label="DMs sent" value={totals.sent} />
          <Stat
            label="Tap rate"
            value={ratio(totals.taps, totals.sent)}
            hint="Opted in after the first message"
            tone={totals.sent > 0 && totals.taps / totals.sent >= 0.4 ? 'good' : 'neutral'}
          />
          <Stat
            label="Reply rate"
            value={ratio(totals.replies, totals.sent)}
            hint="Wrote back in their own words"
          />
        </StatGrid>
      </Card>

      <div
        role="note"
        className="flex gap-3 rounded-[var(--radius-card)] border-l-4 border-[var(--warn)] bg-[var(--warn-soft)] px-4 py-3"
      >
        <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
        <p className="max-w-prose text-sm leading-relaxed">
          <span className="font-bold">These send real DMs to real people.</span> You choose how a
          new automation starts when you save it. Test mode matches comments and logs what it would
          have sent without sending anything. Use it to check your keywords first.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="relative flex min-w-52 flex-1 items-center">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 size-4 text-[var(--fg-subtle)]"
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search automations"
            autoComplete="off"
            placeholder="Search by name, keyword or message…"
            className="pl-9"
          />
        </span>

        {/* Chips rather than a dropdown: four options is fewer taps than a
            select, and the active filter stays visible. */}
        <div className="flex flex-wrap gap-1.5">
          {(['all', ...TRIGGERS.map((t) => t.id)] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setFilter(option)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors duration-150',
                filter === option
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-strong)] text-[var(--fg-muted)] hover:bg-[var(--bg-sunken)]',
              )}
            >
              {option === 'all' ? 'All' : (TRIGGERS.find((t) => t.id === option)?.short ?? option)}
            </button>
          ))}
        </div>
      </div>

      <p
        aria-live="polite"
        className={cn('text-sm', error ? 'text-[var(--bad)]' : 'text-[var(--fg-muted)]')}
      >
        {error ?? notice}
      </p>

      {visible.length === 0 ? (
        <Empty
          title={automations.length === 0 ? 'No automations yet' : 'Nothing matches that'}
          action={
            automations.length === 0 ? (
              <Button variant="primary" asChild>
                <Link href="/automations/new">
                  <Plus aria-hidden="true" />
                  New automation
                </Link>
              </Button>
            ) : undefined
          }
        >
          {automations.length === 0
            ? 'Your captions already ask people to comment a keyword. This answers them automatically, and a DM exchange is one of the few things that reliably drives a profile visit.'
            : 'Try a different keyword, or clear the filter.'}
        </Empty>
      ) : (
        <ul className="flex flex-col gap-3">
          {visible.map((rule) => {
            const keywords = (rule.keywords?.length ? rule.keywords : [rule.keyword]).filter(Boolean);
            const trigger = TRIGGERS.find((t) => t.id === rule.triggerType);
            const live = rule.active && !rule.dryRun;

            return (
              <li key={rule.id}>
                <article
                  className={cn(
                    'relative overflow-hidden rounded-[var(--radius-card)] border bg-[var(--bg-raised)]',
                    live ? 'border-[var(--good)]' : 'border-[var(--border)]',
                  )}
                >
                  {/* A rule that is sending gets a coloured spine. Colour is not
                      the only signal — the badge says it too. */}
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute inset-y-0 left-0 w-1',
                      live
                        ? 'bg-[var(--good)]'
                        : rule.dryRun
                          ? 'bg-[var(--warn)]'
                          : 'bg-[var(--border-strong)]',
                    )}
                  />

                  <div className="flex flex-col gap-3 py-3.5 pr-4 pl-5">
                    <div className="flex flex-wrap items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-sm font-bold tracking-tight">{rule.name}</h2>
                          {keywords.map((keyword) => (
                            <Badge key={keyword} tone="outline">
                              {keyword}
                            </Badge>
                          ))}
                          {live ? (
                            <Badge tone="good">live</Badge>
                          ) : rule.dryRun ? (
                            <Badge tone="warn">dry run</Badge>
                          ) : (
                            <Badge tone="neutral">off</Badge>
                          )}
                        </div>
                        {/* Relative to now, so server and client text can differ by a tick. */}
                        <p className="mt-1 text-xs text-[var(--fg-muted)]" suppressHydrationWarning>
                          {trigger?.label ?? rule.triggerType} · {rule.matchType} · cap{' '}
                          {rule.dailyCap}/day
                          {rule.stats.lastActivity
                            ? ` · last activity ${formatRelative(rule.stats.lastActivity)}`
                            : ''}
                        </p>
                      </div>

                      <Toggle
                        checked={Boolean(rule.active)}
                        label={`${rule.active ? 'Deactivate' : 'Activate'} ${rule.name}`}
                        onChange={(next) =>
                          call('PATCH', { id: rule.id, active: next }, '', `act-${rule.id}`)
                        }
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                      <Funnel stats={rule.stats} />
                      <p className="text-sm leading-relaxed whitespace-pre-wrap text-[var(--fg-muted)]">
                        {truncate(rule.dmText, 180)}
                        {rule.link ? `\n${rule.link}` : ''}
                      </p>
                    </div>

                    {rule.active && rule.dryRun ? (
                      <p className="text-xs text-[var(--warn)]">
                        On, but still in dry run — nothing is being sent. Leave dry run to go live.
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy === `run-${rule.id}`}
                        onClick={() => test(rule.id)}
                      >
                        {busy === `run-${rule.id}` ? (
                          <Loader2 aria-hidden="true" className="animate-spin" />
                        ) : (
                          <Play aria-hidden="true" />
                        )}
                        Test
                      </Button>

                      <Button variant="secondary" size="sm" asChild>
                        <Link href={`/automations/${rule.id}`}>
                          <Pencil aria-hidden="true" />
                          Edit
                        </Link>
                      </Button>

                      <Button
                        variant={rule.dryRun ? 'primary' : 'secondary'}
                        size="sm"
                        onClick={() =>
                          call('PATCH', { id: rule.id, dryRun: !rule.dryRun }, '', `dry-${rule.id}`)
                        }
                      >
                        <FlaskConical aria-hidden="true" />
                        {rule.dryRun ? 'Leave dry run' : 'Back to dry run'}
                      </Button>

                      {confirmDelete === rule.id ? (
                        <span className="ml-auto flex items-center gap-2">
                          <span className="text-xs text-[var(--fg-muted)]">Delete it?</span>
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => {
                              setConfirmDelete(null);
                              call('DELETE', undefined, `?id=${rule.id}`, `del-${rule.id}`);
                            }}
                          >
                            Yes, delete
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(null)}>
                            Keep
                          </Button>
                        </span>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="ml-auto text-[var(--bad)]"
                          onClick={() => setConfirmDelete(rule.id)}
                        >
                          <Trash2 aria-hidden="true" />
                          Delete
                        </Button>
                      )}
                    </div>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}

      <Card>
        <CardHeader
          title="Activity"
          description="Every comment considered, including the ones deliberately not answered."
          as="h2"
        />
        <CardBody>
          {sends.length === 0 ? (
            <p className="text-sm text-[var(--fg-muted)]">Nothing processed yet.</p>
          ) : (
            <div className="overflow-x-auto overscroll-x-contain">
              <table className="w-full min-w-[680px] border-collapse text-sm">
                <caption className="sr-only">Automation send history</caption>
                <thead>
                  <tr className="border-b border-[var(--border-strong)] text-left">
                    <th scope="col" className="px-2 py-2 font-semibold">Status</th>
                    <th scope="col" className="px-2 py-2 font-semibold">Stage</th>
                    <th scope="col" className="px-2 py-2 font-semibold">Person</th>
                    <th scope="col" className="px-2 py-2 font-semibold">Message</th>
                    <th scope="col" className="px-2 py-2 font-semibold">Result</th>
                    <th scope="col" className="px-2 py-2 font-semibold">When</th>
                  </tr>
                </thead>
                <tbody className="rows-cv">
                  {sends.map((send) => (
                    <tr key={send.id} className="border-b border-[var(--border)]">
                      <td className="px-2 py-2">
                        <Badge
                          tone={STATUS_TONE[send.status] ?? 'neutral'}
                          title={send.error ?? undefined}
                        >
                          {send.status}
                        </Badge>
                      </td>
                      <td className="px-2 py-2 text-[var(--fg-muted)]">{send.stage}</td>
                      <td className="px-2 py-2 text-[var(--fg-muted)]">
                        {send.commenterUsername ? `@${send.commenterUsername}` : '—'}
                      </td>
                      <td className="max-w-64 px-2 py-2 text-[var(--fg-muted)]">
                        {truncate(send.commentText, 52)}
                      </td>
                      <td className="px-2 py-2">
                        <span className="flex gap-1">
                          {send.tappedAt ? <Badge tone="accent">tapped</Badge> : null}
                          {send.repliedAt ? <Badge tone="good">replied</Badge> : null}
                          {send.publicReplied ? <Badge tone="neutral">public</Badge> : null}
                          {!send.tappedAt && !send.repliedAt && !send.publicReplied ? (
                            <span className="text-xs text-[var(--fg-subtle)]">—</span>
                          ) : null}
                        </span>
                      </td>
                      <td
                        className="px-2 py-2 whitespace-nowrap text-[var(--fg-subtle)]"
                        suppressHydrationWarning
                      >
                        {formatRelative(send.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
