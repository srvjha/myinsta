import type { Metadata } from 'next';
import { desc } from 'drizzle-orm';
import { ReelComposer } from '@/components/reel-composer';
import { ScheduledQueue } from '@/components/scheduled-queue';
import { db } from '@/lib/db';
import { scheduledPosts } from '@/lib/db/schema';
import { getEnv, isAiConfigured } from '@/lib/env';
import { computeBestTimes } from '@/lib/metrics/analytics';
import { getPostRows } from '@/lib/queries';

export const metadata: Metadata = { title: 'Create' };
export const dynamic = 'force-dynamic';

export default async function CreatePage() {
  const env = getEnv();
  // Best windows come from this account's own history, not a benchmark.
  const posts = await getPostRows(200).catch(() => []);
  const bestTimes = computeBestTimes(posts, env.TIMEZONE).map((slot) => slot.label);

  const queue = await db
    .select()
    .from(scheduledPosts)
    .orderBy(desc(scheduledPosts.createdAt))
    .limit(20)
    .catch(() => []);

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-xl font-bold tracking-tight">Create</h1>
        <p className="mt-0.5 max-w-prose text-sm leading-relaxed text-[var(--fg-muted)]">
          Upload a reel, get captions in English, Hindi or Hinglish, and see them in the frame
          Instagram will actually show — one line before &ldquo;more&rdquo;, with the action rail
          eating the right edge.
        </p>
      </header>

      <ReelComposer aiReady={isAiConfigured()} timeZone={env.TIMEZONE} bestTimes={bestTimes} />

      <ScheduledQueue
        posts={queue}
        timeZone={env.TIMEZONE}
        schedulerRunning={process.env.ENABLE_LOCAL_SCHEDULER !== 'false'}
      />
    </div>
  );
}
