import { formatCompact, formatCount, formatDate, pluralise } from '@/lib/utils';

type Raw = {
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saved: number | null;
};

function total(posts: { raw: Raw }[], key: keyof Raw): number | null {
  let sum = 0;
  let seen = false;
  for (const p of posts) {
    const v = p.raw[key];
    if (v !== null && v !== undefined) {
      sum += v;
      seen = true;
    }
  }
  return seen ? sum : null;
}

/**
 * The lifetime numbers: where the account stands, not how it moved.
 * Per-post totals are summed from each post's latest snapshot, so they cover
 * the posts this app has collected — said underneath when that is fewer than
 * the profile's post count.
 */
export function AccountTotals({
  followers,
  followersAt,
  posts,
  profilePostCount,
  timeZone,
}: {
  followers: number | null;
  followersAt: Date | string | null;
  posts: { raw: Raw }[];
  profilePostCount: number | null;
  timeZone: string;
}) {
  const tiles: { label: string; value: string; title?: string }[] = [
    { label: 'Followers', value: followers === null ? '—' : formatCount(followers) },
    { label: 'Posts', value: formatCount(profilePostCount ?? posts.length) },
  ];
  for (const [label, key] of [
    ['Total views', 'views'],
    ['Likes', 'likes'],
    ['Comments', 'comments'],
    ['Shares', 'shares'],
    ['Saves', 'saved'],
  ] as const) {
    const v = total(posts, key);
    tiles.push({
      label,
      value: v === null ? '—' : formatCompact(v),
      title: v === null ? undefined : formatCount(v),
    });
  }

  const partial = profilePostCount !== null && profilePostCount > posts.length;

  return (
    <section aria-labelledby="totals-h" className="card">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-3.5">
        <h2 id="totals-h" className="text-sm font-semibold">
          All time
        </h2>
        <p className="text-xs text-[var(--fg-subtle)]">
          {followersAt ? `Followers as of ${formatDate(followersAt, timeZone)}. ` : ''}
          {partial
            ? `Totals cover the ${pluralise(posts.length, 'post')} collected so far.`
            : `Totals across ${pluralise(posts.length, 'post')}.`}
        </p>
      </div>
      <dl className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7">
        {tiles.map((t) => (
          <div key={t.label} className="flex min-w-0 flex-col gap-1 px-4 py-3.5">
            <dt className="text-xs text-[var(--fg-subtle)]">{t.label}</dt>
            <dd className="tnum truncate text-2xl leading-tight font-bold tracking-tight" title={t.title}>
              {t.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
