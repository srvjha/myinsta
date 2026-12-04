import { CircleAlert, CircleCheck, CircleDot, Clock, TriangleAlert } from 'lucide-react';
import type { SystemHealth, Tone } from '@/lib/health';
import { cn, formatDateTime, formatRelative } from '@/lib/utils';

const TONE_TEXT: Record<Tone, string> = {
  good: 'text-[var(--good)]',
  warn: 'text-[var(--warn)]',
  bad: 'text-[var(--bad)]',
  neutral: 'text-[var(--fg-muted)]',
};

const TONE_ICON = {
  good: CircleCheck,
  warn: TriangleAlert,
  bad: CircleAlert,
  neutral: CircleDot,
} as const;

/**
 * Section 1: is the machine working?
 *
 * Status first, as words and a colour, so a healthy system costs one glance
 * and a broken one cannot be missed. "Coming up" sits beside it because the
 * honest answer to "is it working" includes "and when does it run next".
 */
export function HealthPanel({ health, timeZone }: { health: SystemHealth; timeZone: string }) {
  const HeadIcon = TONE_ICON[health.overall];

  return (
    <section aria-labelledby="health-heading" className="card overflow-hidden">
      <div
        className={cn(
          'flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--border)] px-4 py-3',
          health.overall === 'bad' && 'bg-[var(--bad-soft)]',
          health.overall === 'warn' && 'bg-[var(--warn-soft)]',
        )}
      >
        <HeadIcon aria-hidden="true" className={cn('size-4 shrink-0', TONE_TEXT[health.overall])} />
        <h2 id="health-heading" className="text-sm font-semibold">
          {health.headline}
        </h2>
        {health.lastRun?.finishedAt ? (
          <span className="text-xs text-[var(--fg-muted)]">
            Last collected {formatRelative(health.lastRun.finishedAt)}
            {health.lastRun.trigger === 'manual' ? ' (by hand)' : ''}
          </span>
        ) : null}
      </div>

      <div className="grid gap-0 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <ul className="grid divide-y divide-[var(--border)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {health.checks.map((check) => {
            const Icon = TONE_ICON[check.tone];
            return (
              <li key={check.key} className="flex min-w-0 flex-col gap-1 px-4 py-3">
                <span className="text-xs text-[var(--fg-subtle)]">{check.label}</span>
                <span className={cn('flex items-center gap-1.5 text-sm font-semibold', TONE_TEXT[check.tone])}>
                  <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                  {check.status}
                </span>
                <span className="text-xs leading-relaxed text-[var(--fg-muted)]">{check.detail}</span>
              </li>
            );
          })}
        </ul>

        <div className="border-t border-[var(--border)] px-4 py-3 lg:border-t-0 lg:border-l">
          <h3 className="flex items-center gap-1.5 text-xs text-[var(--fg-subtle)]">
            <Clock aria-hidden="true" className="size-3.5" />
            Coming up
          </h3>
          <ul className="mt-1.5 flex flex-col gap-1.5">
            {health.upcoming.map((job) => (
              <li key={job.label} className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0">
                  <span className="font-medium">{job.label}</span>
                  <span className="block truncate text-xs text-[var(--fg-subtle)]" title={job.detail}>
                    {job.detail}
                  </span>
                </span>
                <span className="tnum shrink-0 text-right text-xs text-[var(--fg-muted)]">
                  {job.at ? (
                    <>
                      <span className="block font-semibold text-[var(--fg)]">{formatRelative(job.at)}</span>
                      {formatDateTime(job.at, timeZone)}
                    </>
                  ) : (
                    'Not scheduled'
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
