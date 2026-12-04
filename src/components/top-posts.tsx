import Link from 'next/link';
import { ExternalLink, Trophy } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Empty } from '@/components/ui/empty';
import type { PostRow } from '@/lib/queries';
import { formatCompact, formatPercent, truncate } from '@/lib/utils';

/** Top posts with their real thumbnails, served from the local cache. */
export function TopPosts({
  posts,
  metric = 'engagement_by_reach',
  metricLabel = 'engagement',
  limit = 3,
}: {
  posts: PostRow[];
  metric?: string;
  metricLabel?: string;
  limit?: number;
}) {
  const ranked = [...posts]
    .filter((p) => p.deltas[metric]?.value !== null && p.deltas[metric]?.value !== undefined)
    .sort((a, b) => (b.deltas[metric]?.value ?? 0) - (a.deltas[metric]?.value ?? 0))
    .slice(0, limit);

  if (ranked.length === 0) {
    return <Empty title="No ranked posts yet">Metrics arrive with the first ingest.</Empty>;
  }

  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {ranked.map((post, index) => (
        <li
          key={post.id}
          className="relative flex gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-sunken)] p-3"
        >
          <span className="absolute top-2.5 right-3 text-xs font-bold text-[var(--fg-subtle)]">
            #{index + 1}
          </span>

          {/* Instagram's signed URLs expire, so these come from our own cache. */}
          <img
            src={`/api/media/${post.id}/thumb`}
            alt=""
            width={128}
            height={160}
            loading={index > 1 ? 'lazy' : undefined}
            className="h-20 w-16 shrink-0 rounded-lg border border-[var(--border)] bg-[var(--bg-raised)] object-cover"
          />

          <div className="flex min-w-0 flex-col gap-1.5 pr-6">
            <Link
              href={`/posts/${post.id}`}
              className="truncate text-sm font-medium underline decoration-[var(--border-strong)] underline-offset-4 hover:decoration-[var(--accent)]"
            >
              {truncate(post.tags?.topic ?? post.caption?.split('\n')[0] ?? post.id, 42)}
            </Link>

            <span className="flex flex-wrap items-center gap-1.5">
              <Badge tone="good">
                {formatPercent(post.deltas[metric]?.value, 2)} {metricLabel}
              </Badge>
              <span className="tnum text-xs text-[var(--fg-subtle)]">
                {formatCompact(post.raw.reach)} reach
              </span>
              <span className="tnum text-xs text-[var(--fg-subtle)]">
                {formatCompact(post.raw.views)} views
              </span>
            </span>

            {post.permalink ? (
              <a
                href={post.permalink}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex w-fit items-center gap-1 text-xs text-[var(--fg-subtle)] hover:text-[var(--accent)]"
              >
                Open on Instagram
                <ExternalLink aria-hidden="true" className="size-3" />
              </a>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function TopPostsHeader({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <Trophy aria-hidden="true" className="size-4 text-[var(--fg-muted)]" />
      {children}
    </span>
  );
}
