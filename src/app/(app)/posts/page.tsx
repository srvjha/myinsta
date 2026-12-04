import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PostTable } from '@/components/post-table';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { getEnv } from '@/lib/env';
import { getPostRows } from '@/lib/queries';
import { pluralise } from '@/lib/utils';

export const metadata: Metadata = { title: 'Post Explorer' };
export const dynamic = 'force-dynamic';

export default async function PostsPage() {
  const posts = await getPostRows(300).catch(() => []);

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-xl font-bold tracking-tight">Post Explorer</h1>
        <p className="mt-0.5 max-w-prose text-sm text-[var(--fg-muted)]">
          {pluralise(posts.length, 'post')}, sorted by sends per reach rather than views. Every cell
          is coloured by its distance from this account&rsquo;s own rolling median — hover a value to
          see the median and how many comparable posts it came from.
        </p>
      </header>

      <Card>
        <CardHeader
          title="All Posts"
          description="Filters and sort live in the URL, so any view here is a shareable link."
          as="h2"
        />
        <CardBody>
          <Suspense fallback={<p className="text-sm text-[var(--fg-muted)]">Loading table…</p>}>
            <PostTable posts={posts} timeZone={getEnv().TIMEZONE} />
          </Suspense>
        </CardBody>
      </Card>
    </div>
  );
}
