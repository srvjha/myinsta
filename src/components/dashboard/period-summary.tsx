import Link from 'next/link';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Minus } from 'lucide-react';
import { describeChange, PERIOD_OPTIONS, type Change, type PeriodComparison } from '@/lib/metrics/period';
import { cn, formatCompact, formatCount, formatDate, formatPercent, pluralise } from '@/lib/utils';

const CHANGE_STYLE: Record<Change['tone'], { cls: string; Icon: typeof ArrowRight }> = {
  good: { cls: 'text-[var(--good)]', Icon: ArrowUpRight },
  bad: { cls: 'text-[var(--bad)]', Icon: ArrowDownRight },
  flat: { cls: 'text-[var(--fg-muted)]', Icon: Minus },
  none: { cls: 'text-[var(--fg-subtle)]', Icon: Minus },
};

function Tile({
  label,
  value,
  change,
  explain,
}: {
  label: string;
  value: string;
  change: Change;
  explain: string;
}) {
  const { cls, Icon } = CHANGE_STYLE[change.tone];
  return (
    <div className="flex min-w-0 flex-col gap-1 px-4 py-3.5">
      <dt className="text-xs text-[var(--fg-subtle)]">{label}</dt>
      <dd className="tnum text-2xl leading-tight font-bold tracking-tight">{value}</dd>
      <dd className={cn('flex items-start gap-1 text-xs font-medium', cls)}>
        <Icon aria-hidden="true" className="mt-px size-3.5 shrink-0" />
        <span>{change.text}</span>
      </dd>
      <dd className="text-[11px] leading-relaxed text-[var(--fg-subtle)]">{explain}</dd>
    </div>
  );
}

/**
 * Section 2: four numbers, each with its change in words.
 *
 * Deliberately four. Reach, replays, saves and the rest live on the post
 * pages; here each number has to earn its place by answering "better or
 * worse than before?" on its own.
 */
export function PeriodSummary({
  period,
  timeZone,
}: {
  period: PeriodComparison;
  timeZone: string;
}) {
  const { current, previous, followers, days } = period;

  const followerValue =
    followers.change === null
      ? formatCount(followers.now)
      : `${followers.change >= 0 ? '+' : ''}${formatCount(followers.change)}`;

  const followerChange: Change =
    followers.change === null
      ? { text: 'Needs two snapshots to measure growth', tone: 'none' }
      : {
          text: `${formatCount(followers.now)} now, from ${formatCount(followers.then)}`,
          tone: followers.change > 0 ? 'good' : followers.change < 0 ? 'bad' : 'flat',
        };

  const followerExplain =
    followers.change === null
      ? 'Total followers.'
      : followers.exact
        ? `Net change over the last ${days} days.`
        : `Net change since ${formatDate(followers.thenAt, timeZone)}, the nearest snapshot to the start of this period.`;

  return (
    <section aria-labelledby="period-heading" className="card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
        <div className="min-w-0">
          <h2 id="period-heading" className="text-sm font-semibold">
            How the account is doing
          </h2>
          <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
            Last {days} days against the {days} days before.
          </p>
        </div>
        <nav aria-label="Comparison period" className="flex rounded-lg border border-[var(--border)] p-0.5">
          {PERIOD_OPTIONS.map((option) => (
            <Link
              key={option}
              href={option === 30 ? '/' : `/?period=${option}`}
              scroll={false}
              aria-current={option === days ? 'true' : undefined}
              className={cn(
                'tnum rounded-md px-2.5 py-1 text-xs font-medium',
                option === days
                  ? 'bg-[var(--accent-soft)] text-[var(--fg)]'
                  : 'text-[var(--fg-muted)] hover:text-[var(--fg)]',
              )}
            >
              {option} days
            </Link>
          ))}
        </nav>
      </div>

      <dl className="grid grid-cols-1 divide-y divide-[var(--border)] sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0">
        <Tile label="Followers gained" value={followerValue} change={followerChange} explain={followerExplain} />
        <Tile
          label="Posts published"
          value={String(current.postCount)}
          change={describeChange(current.postCount, previous.postCount, {
            kind: 'count',
            days,
            noun: previous.postCount === 1 ? 'post' : 'posts',
          })}
          explain={`${pluralise(previous.postCount, 'post')} in the ${days} days before.`}
        />
        <Tile
          label="Typical views per post"
          value={formatCompact(current.typicalViews)}
          change={describeChange(current.typicalViews, previous.typicalViews, { kind: 'ratio', days })}
          explain="The middle post, so one viral hit does not hide a quiet month."
        />
        <Tile
          label="Engagement rate"
          value={formatPercent(current.engagementRate, 1)}
          change={describeChange(current.engagementRate, previous.engagementRate, { kind: 'ratio', days })}
          explain="Of the people reached, the share who liked, commented, shared or saved."
        />
      </dl>

      {period.stillCollecting > 0 ? (
        <p className="border-t border-[var(--border)] px-4 py-2 text-[11px] text-[var(--fg-subtle)]">
          {pluralise(period.stillCollecting, 'post')} from the last two days {period.stillCollecting === 1 ? 'is' : 'are'} still
          gathering views, so this period will look a little better by the end of the week.
        </p>
      ) : null}
    </section>
  );
}
