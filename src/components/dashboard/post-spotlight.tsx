import Link from 'next/link';
import { ExternalLink, ThumbsDown, ThumbsUp } from 'lucide-react';
import { Empty } from '@/components/ui/empty';
import type { Spotlight } from '@/lib/metrics/period';
import { cn, formatCompact, formatDate, truncate } from '@/lib/utils';

function SpotlightList({
  items,
  tone,
  timeZone,
  empty,
}: {
  items: Spotlight[];
  tone: 'good' | 'bad';
  timeZone: string;
  empty: string;
}) {
  if (items.length === 0) return <Empty title={empty} className="py-4" />;

  return (
    <ol className="flex flex-col">
      {items.map(({ post, reasons }) => (
        <li
          key={post.id}
          className="flex gap-3 border-b border-[var(--border)] py-3 first:pt-0 last:border-b-0 last:pb-0"
        >
          <img
            src={`/api/media/${post.id}/thumb`}
            alt=""
            width={40}
            height={50}
            loading="lazy"
            className="h-12 w-10 shrink-0 rounded border border-[var(--border)] bg-[var(--bg-sunken)] object-cover"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="flex min-w-0 items-center gap-2">
              <Link
                href={`/posts/${post.id}`}
                className="min-w-0 truncate text-sm font-medium underline decoration-[var(--border-strong)] underline-offset-4 hover:decoration-[var(--accent)]"
              >
                {truncate(post.tags?.topic ?? post.caption?.split('\n')[0] ?? 'Untitled post', 60)}
              </Link>
              {post.permalink ? (
                <a
                  href={post.permalink}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="shrink-0 text-[var(--fg-subtle)] hover:text-[var(--accent)]"
                  aria-label="Open on Instagram"
                >
                  <ExternalLink aria-hidden="true" className="size-3" />
                </a>
              ) : null}
            </span>
            <span className="tnum text-[11px] text-[var(--fg-subtle)]">
              {formatDate(post.publishedAt, timeZone)} · {formatCompact(post.raw.views)} views ·{' '}
              {formatCompact(post.raw.reach)} reached
            </span>
            <ul className="flex flex-col gap-0.5">
              {reasons.map((reason) => (
                <li
                  key={reason}
                  className={cn(
                    'text-xs leading-relaxed',
                    tone === 'good' ? 'text-[var(--good)]' : 'text-[var(--bad)]',
                  )}
                >
                  {reason}
                </li>
              ))}
            </ul>
          </div>
        </li>
      ))}
    </ol>
  );
}

/**
 * Section 3: what is working and what is not, with the reason in words.
 *
 * Each post is read against this account's own usual numbers, so "above
 * usual" means above you, not above some industry average.
 */
export function PostSpotlight({
  top,
  weak,
  scopeLabel,
  timeZone,
}: {
  top: Spotlight[];
  weak: Spotlight[];
  scopeLabel: string;
  timeZone: string;
}) {
  return (
    <section aria-labelledby="spotlight-heading" className="card">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
        <div className="min-w-0">
          <h2 id="spotlight-heading" className="text-sm font-semibold">
            What&rsquo;s working, and what isn&rsquo;t
          </h2>
          <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
            {scopeLabel}, each compared with your own usual numbers.
          </p>
        </div>
        <Link
          href="/posts"
          className="text-xs font-medium text-[var(--fg-muted)] underline decoration-[var(--border-strong)] underline-offset-4 hover:text-[var(--fg)]"
        >
          All posts
        </Link>
      </div>
      <div className="grid gap-0 md:grid-cols-2">
        <div className="px-4 py-3.5">
          <h3 className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-[var(--good)]">
            <ThumbsUp aria-hidden="true" className="size-3.5" />
            Working
          </h3>
          <SpotlightList items={top} tone="good" timeZone={timeZone} empty="Nothing clearly above your usual yet." />
        </div>
        <div className="border-t border-[var(--border)] px-4 py-3.5 md:border-t-0 md:border-l">
          <h3 className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-[var(--bad)]">
            <ThumbsDown aria-hidden="true" className="size-3.5" />
            Falling short
          </h3>
          <SpotlightList items={weak} tone="bad" timeZone={timeZone} empty="Nothing clearly below your usual. Good." />
        </div>
      </div>
    </section>
  );
}
