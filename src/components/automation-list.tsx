'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownWideNarrow,
  AtSign,
  CircleDashed,
  MessageCircle,
  Plus,
  Search,
  Send,
} from 'lucide-react';
import {
  AutomationMenu,
  AutomationSwitch,
  useAutomationActions,
} from '@/components/automation-actions';
import { Button } from '@/components/ui/button';
import { Empty } from '@/components/ui/empty';
import { Input, Select } from '@/components/ui/field';
import { Segmented } from '@/components/ui/segmented';
import { StatStrip } from '@/components/ui/stat-strip';
import type { DmAutomation } from '@/lib/db/schema';
import type { AutomationStats } from '@/lib/automations/stats';
import { TRIGGERS, type TriggerType } from '@/lib/automations/kinds';
import { cn, formatCount, formatPercent, formatRelative } from '@/lib/utils';

export type AutomationRow = DmAutomation & { stats: AutomationStats; recentFailures: number };

type Status = 'all' | 'live' | 'test' | 'paused' | 'attention';
type Sort = 'activity' | 'sent' | 'updated' | 'name';

export const TRIGGER_ICON: Record<TriggerType, typeof MessageCircle> = {
  comment: MessageCircle,
  dm: Send,
  story_reply: CircleDashed,
  mention: AtSign,
};

function ratio(part: number, whole: number): string {
  return whole > 0 ? formatPercent(part / whole, 0) : '—';
}

function statusOf(rule: AutomationRow): Exclude<Status, 'all' | 'attention'> {
  if (!rule.active) return 'paused';
  return rule.dryRun ? 'test' : 'live';
}

const STATUS_TEXT = { live: 'Live', test: 'Test mode', paused: 'Paused' } as const;

/**
 * One line per rule: what it is, how many DMs it sent, and the switch.
 * Everything else (funnel, per-post numbers, the send log) lives on the
 * rule's own report page, one click away, so the list stays short at twenty
 * rules as well as at three.
 */
export function AutomationList({ automations }: { automations: AutomationRow[] }) {
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const actions = useAutomationActions((text, failed) => setMessage({ text, failed }));
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<Status>('all');
  const [trigger, setTrigger] = useState<TriggerType | 'all'>('all');
  const [sort, setSort] = useState<Sort>('activity');
  const searchRef = useRef<HTMLInputElement>(null);

  // "/" jumps to search, as in most list views.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (e.key !== '/' || e.metaKey || e.ctrlKey) return;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      e.preventDefault();
      searchRef.current?.focus();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const counts = useMemo(() => {
    const c = { all: automations.length, live: 0, test: 0, paused: 0, attention: 0 };
    for (const rule of automations) {
      c[statusOf(rule)] += 1;
      if (rule.recentFailures > 0) c.attention += 1;
    }
    return c;
  }, [automations]);

  const totals = useMemo(
    () =>
      automations.reduce(
        (acc, rule) => ({
          sent: acc.sent + rule.stats.sent,
          taps: acc.taps + rule.stats.taps,
          replies: acc.replies + rule.stats.replies,
        }),
        { sent: 0, taps: 0, replies: 0 },
      ),
    [automations],
  );

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = automations.filter((rule) => {
      if (status === 'attention' ? rule.recentFailures === 0 : status !== 'all' && statusOf(rule) !== status) {
        return false;
      }
      if (trigger !== 'all' && rule.triggerType !== trigger) return false;
      if (!needle) return true;
      return [rule.name, rule.keyword, ...(rule.keywords ?? [])].join(' ').toLowerCase().includes(needle);
    });
    const time = (d: Date | string | null | undefined) => (d ? new Date(d).getTime() : 0);
    return list.sort((a, b) => {
      if (sort === 'sent') return b.stats.sent - a.stats.sent;
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'updated') return time(b.updatedAt) - time(a.updatedAt);
      return time(b.stats.lastActivity) - time(a.stats.lastActivity) || time(b.createdAt) - time(a.createdAt);
    });
  }, [automations, query, status, trigger, sort]);

  return (
    <div className="flex flex-col gap-5">
      <StatStrip
        items={[
          { label: 'Live', value: counts.live, hint: `${counts.test} in test mode, ${counts.paused} paused` },
          { label: 'DMs sent', value: formatCount(totals.sent), hint: 'All time' },
          {
            label: 'Tap rate',
            value: ratio(totals.taps, totals.sent),
            hint: `${formatCount(totals.taps)} opted in`,
          },
          {
            label: 'Reply rate',
            value: ratio(totals.replies, totals.sent),
            hint: `${formatCount(totals.replies)} wrote back`,
          },
          {
            label: 'Needs attention',
            value: counts.attention,
            tone: counts.attention > 0 ? 'warn' : 'neutral',
            hint:
              counts.attention > 0 ? (
                <button
                  type="button"
                  className="underline underline-offset-4 hover:text-[var(--fg)]"
                  onClick={() => setStatus('attention')}
                >
                  Show them
                </button>
              ) : (
                'No failed sends this week'
              ),
          },
        ]}
      />

      <div className="flex flex-col gap-3">
        <Segmented
          className="self-start"
          label="Filter by status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: 'All', count: counts.all },
            { value: 'live', label: 'Live', count: counts.live },
            { value: 'test', label: 'Test mode', count: counts.test },
            { value: 'paused', label: 'Paused', count: counts.paused },
            { value: 'attention', label: 'Needs attention', count: counts.attention, alert: true },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex min-w-56 flex-[2_1_16rem] items-center">
            <span className="sr-only">Search automations</span>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 size-4 text-[var(--fg-subtle)]"
            />
            <Input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
              placeholder="Search by name or keyword…"
              className="pr-10 pl-9"
            />
            <kbd className="pointer-events-none absolute right-2.5 rounded border border-[var(--border-strong)] px-1.5 text-[11px] text-[var(--fg-subtle)]">
              /
            </kbd>
          </label>
          <Select
            aria-label="Filter by trigger"
            value={trigger}
            onChange={(e) => setTrigger(e.target.value as TriggerType | 'all')}
            className="flex-[1_1_10rem]"
          >
            <option value="all">All triggers</option>
            {TRIGGERS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </Select>
          <span className="relative flex flex-[1_1_11rem] items-center">
            <ArrowDownWideNarrow
              aria-hidden="true"
              className="pointer-events-none absolute left-3 size-4 text-[var(--fg-subtle)]"
            />
            <Select
              aria-label="Sort"
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
              className="pl-9"
            >
              <option value="activity">Latest activity</option>
              <option value="sent">Most DMs sent</option>
              <option value="updated">Last edited</option>
              <option value="name">Name</option>
            </Select>
          </span>
        </div>
      </div>

      {message ? (
        <p
          role="status"
          className={cn('text-sm', message.failed ? 'text-[var(--bad)]' : 'text-[var(--fg-muted)]')}
        >
          {message.text}
        </p>
      ) : null}

      {visible.length === 0 ? (
        <Empty
          title={automations.length === 0 ? 'No automations yet' : 'Nothing matches'}
          action={
            automations.length === 0 ? (
              <Button variant="primary" asChild>
                <Link href="/automations/new">
                  <Plus aria-hidden="true" />
                  New automation
                </Link>
              </Button>
            ) : (
              <Button
                variant="secondary"
                onClick={() => {
                  setQuery('');
                  setStatus('all');
                  setTrigger('all');
                }}
              >
                Clear filters
              </Button>
            )
          }
        >
          {automations.length === 0
            ? 'Reply to a keyword comment with a DM. New automations start in test mode, so you can check the matches before anything is sent.'
            : 'No automation matches these filters.'}
        </Empty>
      ) : (
        <ul className="card divide-y divide-[var(--border)] overflow-hidden p-0">
          {visible.map((rule) => {
            const keywords = (rule.keywords?.length ? rule.keywords : [rule.keyword]).filter(Boolean);
            const triggerSpec = TRIGGERS.find((t) => t.id === rule.triggerType);
            const Icon = TRIGGER_ICON[rule.triggerType as TriggerType] ?? MessageCircle;
            const state = statusOf(rule);

            return (
              <li
                key={rule.id}
                className="group relative flex items-center gap-3 px-3 py-3 transition-colors duration-150 hover:bg-[var(--bg-sunken)] sm:gap-4 sm:px-4"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex size-10 shrink-0 items-center justify-center rounded-xl border',
                    state === 'live'
                      ? 'border-[color-mix(in_oklab,var(--on)_35%,transparent)] bg-[color-mix(in_oklab,var(--on)_12%,transparent)] text-[var(--on)]'
                      : 'border-[var(--border)] bg-[var(--bg-sunken)] text-[var(--fg-subtle)]',
                  )}
                >
                  <Icon className="size-[18px]" />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                    {/* The name is the link; it stretches over the row, and the
                        switch and menu sit above it so they stay clickable. */}
                    <Link
                      href={`/automations/${rule.id}`}
                      className="truncate font-semibold tracking-tight outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-[var(--accent)]"
                    >
                      {rule.name}
                    </Link>
                    <span className="flex flex-wrap gap-1">
                      {keywords.slice(0, 3).map((keyword, i) => (
                        <span
                          key={keyword}
                          className={cn(
                            'rounded-md bg-[var(--flat-soft)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--fg-muted)]',
                            i > 0 && 'max-sm:hidden',
                          )}
                        >
                          {keyword}
                        </span>
                      ))}
                      {keywords.length > 3 ? (
                        <span className="px-1 text-[11px] text-[var(--fg-subtle)]">
                          +{keywords.length - 3}
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <p
                    className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-[var(--fg-muted)]"
                    suppressHydrationWarning
                  >
                    <span
                      className={cn(
                        'font-medium',
                        state === 'live' && 'text-[var(--fg)]',
                        state === 'test' && 'text-[var(--warn)]',
                      )}
                    >
                      {STATUS_TEXT[state]}
                    </span>
                    <span>{triggerSpec?.short ?? rule.triggerType}</span>
                    <span className="hidden sm:inline">
                      {rule.stats.lastActivity
                        ? `Last activity ${formatRelative(rule.stats.lastActivity)}`
                        : 'No activity yet'}
                    </span>
                  </p>
                  {rule.recentFailures > 0 ? (
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--warn)]">
                      <AlertTriangle aria-hidden="true" className="size-3.5" />
                      {rule.recentFailures} failed this week
                    </p>
                  ) : null}
                </div>

                <dl className="flex shrink-0 items-center gap-5 text-right sm:gap-8">
                  <div>
                    <dt className="sr-only">DMs sent</dt>
                    <dd className="tnum text-lg leading-tight font-semibold">
                      {formatCount(rule.stats.sent)}
                    </dd>
                    <dd aria-hidden="true" className="text-xs text-[var(--fg-subtle)]">
                      DMs sent
                    </dd>
                  </div>
                  <div className="hidden md:block">
                    <dt className="sr-only">Tap rate</dt>
                    <dd className="tnum text-lg leading-tight font-semibold">
                      {ratio(rule.stats.taps, rule.stats.sent)}
                    </dd>
                    <dd aria-hidden="true" className="text-xs text-[var(--fg-subtle)]">
                      Tap rate
                    </dd>
                  </div>
                  <div className="hidden lg:block">
                    <dt className="sr-only">Reply rate</dt>
                    <dd className="tnum text-lg leading-tight font-semibold">
                      {ratio(rule.stats.replies, rule.stats.sent)}
                    </dd>
                    <dd aria-hidden="true" className="text-xs text-[var(--fg-subtle)]">
                      Reply rate
                    </dd>
                  </div>
                </dl>

                <div className="relative z-10 flex shrink-0 items-center gap-1">
                  <AutomationSwitch
                    id={rule.id}
                    name={rule.name}
                    active={Boolean(rule.active)}
                    actions={actions}
                  />
                  <AutomationMenu
                    id={rule.id}
                    name={rule.name}
                    dryRun={Boolean(rule.dryRun)}
                    actions={actions}
                    showView
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
