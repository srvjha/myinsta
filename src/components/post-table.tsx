'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { parseAsString, parseAsStringLiteral, useQueryStates } from 'nuqs';
import { ArrowDown, ArrowUp, ExternalLink } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { DeltaCell } from '@/components/ui/delta';
import { Empty } from '@/components/ui/empty';
import { Label, Select } from '@/components/ui/field';
import type { PostRow } from '@/lib/queries';
import { METRIC_LABELS } from '@/lib/metrics/derive';
import {
  AUDIENCE_TARGETS,
  CTA_TYPES,
  FIRST_FRAME_STYLES,
  FORMATS,
  FRAMINGS,
  HOOK_TYPES,
  LANGUAGE_MIXES,
  TOPIC_CLUSTERS,
} from '@/lib/metrics/enums';
import { cn, formatCompact, formatDate, formatRatio, truncate } from '@/lib/utils';

/** Views sits on the right edge on purpose. It is a vanity column. */
const SORTABLE = [
  'sends_per_reach',
  'engagement_by_reach',
  'saves_per_reach',
  'replay_ratio',
  'watch_through_rate',
  'skip_rate',
  'velocity_ratio',
  'published_at',
  'views',
] as const;

const FILTERS = [
  { key: 'cluster', label: 'Topic Cluster', field: 'topicCluster', options: TOPIC_CLUSTERS },
  { key: 'hook', label: 'Hook Type', field: 'hookType', options: HOOK_TYPES },
  { key: 'framing', label: 'Framing', field: 'framing', options: FRAMINGS },
  { key: 'format', label: 'Format', field: 'format', options: FORMATS },
  { key: 'cta', label: 'CTA', field: 'ctaType', options: CTA_TYPES },
  { key: 'language', label: 'Language', field: 'languageMix', options: LANGUAGE_MIXES },
  { key: 'frame', label: 'First Frame', field: 'firstFrameStyle', options: FIRST_FRAME_STYLES },
  { key: 'audience', label: 'Audience', field: 'audienceTarget', options: AUDIENCE_TARGETS },
] as const;

export function PostTable({ posts, timeZone }: { posts: PostRow[]; timeZone: string }) {
  // Sort and filters live in the URL, so a view is linkable and survives reload.
  const [state, setState] = useQueryStates({
    sort: parseAsStringLiteral(SORTABLE).withDefault('sends_per_reach'),
    dir: parseAsStringLiteral(['asc', 'desc'] as const).withDefault('desc'),
    cluster: parseAsString.withDefault(''),
    hook: parseAsString.withDefault(''),
    framing: parseAsString.withDefault(''),
    format: parseAsString.withDefault(''),
    cta: parseAsString.withDefault(''),
    language: parseAsString.withDefault(''),
    frame: parseAsString.withDefault(''),
    audience: parseAsString.withDefault(''),
    tagged: parseAsStringLiteral(['all', 'tagged', 'untagged'] as const).withDefault('all'),
  });

  const rows = useMemo(() => {
    const filtered = posts.filter((post) => {
      if (state.tagged === 'tagged' && !post.tags) return false;
      if (state.tagged === 'untagged' && post.tags) return false;
      for (const filter of FILTERS) {
        const wanted = state[filter.key];
        if (!wanted) continue;
        if ((post.tags?.[filter.field] ?? '') !== wanted) return false;
      }
      return true;
    });

    const value = (post: PostRow): number => {
      switch (state.sort) {
        case 'published_at':
          return post.publishedAt.getTime();
        case 'views':
          return post.raw.views ?? -1;
        case 'velocity_ratio':
          return post.velocityRatio ?? -1;
        default:
          return post.deltas[state.sort]?.value ?? -1;
      }
    };

    return [...filtered].sort((a, b) =>
      state.dir === 'desc' ? value(b) - value(a) : value(a) - value(b),
    );
  }, [posts, state]);

  function toggleSort(column: (typeof SORTABLE)[number]) {
    if (state.sort === column) {
      void setState({ dir: state.dir === 'desc' ? 'asc' : 'desc' });
    } else {
      // Skip rate is the one metric where lower is better, so it opens ascending.
      void setState({ sort: column, dir: column === 'skip_rate' ? 'asc' : 'desc' });
    }
  }

  const activeFilters = FILTERS.filter((f) => state[f.key]).length + (state.tagged === 'all' ? 0 : 1);

  /** aria-sort belongs on the header cell, not the button inside it. */
  function sortState(column: (typeof SORTABLE)[number]) {
    if (state.sort !== column) return 'none' as const;
    return state.dir === 'desc' ? ('descending' as const) : ('ascending' as const);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-36 flex-col gap-1.5">
          <Label htmlFor="filter-tagged">Tagging</Label>
          <Select
            id="filter-tagged"
            value={state.tagged}
            onChange={(e) => void setState({ tagged: e.target.value as typeof state.tagged })}
          >
            <option value="all">All posts</option>
            <option value="tagged">Tagged only</option>
            <option value="untagged">Untagged only</option>
          </Select>
        </div>

        {FILTERS.map((filter) => (
          <div key={filter.key} className="flex min-w-36 flex-col gap-1.5">
            <Label htmlFor={`filter-${filter.key}`}>{filter.label}</Label>
            <Select
              id={`filter-${filter.key}`}
              value={state[filter.key]}
              onChange={(e) => void setState({ [filter.key]: e.target.value || null })}
            >
              <option value="">Any</option>
              {filter.options.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
          </div>
        ))}

        {activeFilters > 0 ? (
          <button
            type="button"
            onClick={() =>
              void setState({
                cluster: null,
                hook: null,
                framing: null,
                format: null,
                cta: null,
                language: null,
                frame: null,
                audience: null,
                tagged: null,
              })
            }
            className="h-9 rounded-lg px-2.5 text-sm font-semibold text-[var(--accent)] underline decoration-[var(--fg-subtle)] underline-offset-4 hover:decoration-[var(--accent)]"
          >
            Clear {activeFilters} Filters
          </button>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <Empty title="No posts match these filters">
          {posts.length === 0
            ? 'No post metrics have been collected yet. Run an ingest, or load demo data with pnpm db:seed.'
            : 'Loosen a filter, or clear them all.'}
        </Empty>
      ) : (
        <div className="overflow-x-auto overscroll-x-contain">
          <table className="w-full min-w-[1000px] border-collapse text-sm">
            <caption className="sr-only">
              Every collected post with its derived metrics, coloured by delta from this account’s
              rolling median.
            </caption>
            <thead>
              <tr className="border-b border-[var(--border-strong)] text-left">
                <th scope="col" className="px-2 py-2 font-semibold">
                  Post
                </th>
                {(
                  [
                    'sends_per_reach',
                    'engagement_by_reach',
                    'saves_per_reach',
                    'replay_ratio',
                    'watch_through_rate',
                    'skip_rate',
                    'velocity_ratio',
                  ] as const
                ).map((metric) => (
                  <th
                    key={metric}
                    scope="col"
                    aria-sort={sortState(metric)}
                    className="px-2 py-2 font-semibold"
                  >
                    <SortButton
                      label={METRIC_LABELS[metric] ?? metric}
                      active={state.sort === metric}
                      dir={state.dir}
                      onClick={() => toggleSort(metric)}
                    />
                  </th>
                ))}
                <th scope="col" aria-sort={sortState('published_at')} className="px-2 py-2 font-semibold">
                  <SortButton
                    label="Published"
                    active={state.sort === 'published_at'}
                    dir={state.dir}
                    onClick={() => toggleSort('published_at')}
                  />
                </th>
                <th
                  scope="col"
                  aria-sort={sortState('views')}
                  className="px-2 py-2 text-right font-semibold text-[var(--fg-subtle)]"
                >
                  <SortButton
                    label="Views"
                    active={state.sort === 'views'}
                    dir={state.dir}
                    onClick={() => toggleSort('views')}
                  />
                </th>
              </tr>
            </thead>
            <tbody className="rows-cv">
              {rows.map((post) => (
                <tr
                  key={post.id}
                  className="border-b border-[var(--border)] transition-colors duration-150 hover:bg-[var(--bg-sunken)]"
                >
                  <th scope="row" className="max-w-80 px-2 py-2 text-left font-normal">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {/* Served from the local cache; Instagram's URLs expire. */}
                      <img
                        src={`/api/media/${post.id}/thumb`}
                        alt=""
                        width={48}
                        height={60}
                        loading="lazy"
                        className="h-12 w-10 shrink-0 rounded-md border border-[var(--border)] bg-[var(--bg-sunken)] object-cover"
                      />
                      <div className="flex min-w-0 flex-col gap-1">
                      <Link
                        href={`/posts/${post.id}`}
                        className="truncate font-medium underline decoration-[var(--border-strong)] underline-offset-4 hover:decoration-[var(--accent)]"
                      >
                        {post.tags?.topic ??
                          truncate(post.caption?.split('\n')[0], 54) ??
                          post.id}
                      </Link>
                      <span className="flex flex-wrap items-center gap-1">
                        {post.tags?.topicCluster ? (
                          <Badge tone="accent">{post.tags.topicCluster}</Badge>
                        ) : (
                          <Badge tone="warn">untagged</Badge>
                        )}
                        {post.tags?.framing ? (
                          <Badge tone="outline">{post.tags.framing}</Badge>
                        ) : null}
                        {post.permalink ? (
                          <a
                            href={post.permalink}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="text-[var(--fg-subtle)] hover:text-[var(--accent)]"
                            aria-label="Open on Instagram"
                          >
                            <ExternalLink aria-hidden="true" className="size-3" />
                          </a>
                        ) : null}
                      </span>
                      </div>
                    </div>
                  </th>

                  {(
                    [
                      'sends_per_reach',
                      'engagement_by_reach',
                      'saves_per_reach',
                      'replay_ratio',
                      'watch_through_rate',
                      'skip_rate',
                    ] as const
                  ).map((metric) => (
                    <td key={metric} className="px-2 py-2">
                      <DeltaCell metric={metric} delta={post.deltas[metric]} />
                    </td>
                  ))}

                  <td className="tnum px-2 py-2 text-[var(--fg-muted)]">
                    {formatRatio(post.velocityRatio)}
                  </td>
                  <td className="tnum px-2 py-2 whitespace-nowrap text-[var(--fg-muted)]">
                    {formatDate(post.publishedAt, timeZone)}
                  </td>
                  <td className="tnum px-2 py-2 text-right text-[var(--fg-subtle)]">
                    {formatCompact(post.raw.views)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function SortButton({
  label,
  active,
  dir,
  onClick,
}: {
  label: string;
  active: boolean;
  dir: 'asc' | 'desc';
  onClick: () => void;
}) {
  const Icon = dir === 'desc' ? ArrowDown : ArrowUp;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1 rounded px-1 py-0.5 text-left whitespace-nowrap',
        'transition-colors duration-150 hover:text-[var(--accent)]',
        active ? 'text-[var(--accent)]' : 'text-[var(--fg-muted)]',
      )}
    >
      {label}
      {active ? <Icon aria-hidden="true" className="size-3" /> : null}
    </button>
  );
}
