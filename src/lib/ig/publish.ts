import 'server-only';
import { randomBytes } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { and, eq, inArray, isNotNull, lt, lte, or, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { captionJobs, scheduledPosts, type ScheduledPost } from '@/lib/db/schema';
import { coverPathFor, publishableVideoPath } from '@/lib/captions/pipeline';
import { getEnv, getFeatureFlags, getPublicOrigin } from '@/lib/env';
import { graph } from './client';
import { requireToken } from './token';

/**
 * Publishing to Instagram, and the two things that make it awkward.
 *
 * 1. Meta FETCHES the video (and the optional cover) from a public HTTPS URL;
 *    it does not accept an upload. On the always-on server (APP_URL is public
 *    https) it fetches them from /api/media/public/<token> here. Localhost is
 *    unreachable, so there the files go to fal's storage first.
 * 2. There is no scheduling API. You publish now or not at all. The queue and
 *    the timer live here, and a cron fires each post at its moment.
 *
 * Meta allows 50 published posts per rolling 24 hours.
 */
export const DAILY_PUBLISH_LIMIT = 50;

/**
 * Container processing is async; Meta asks you to poll rather than block.
 *
 * The poll is capped well inside a serverless function's lifetime (300s on
 * Vercel Hobby). Running out of time is not a failure: the container id is
 * already saved, so the post goes back in the queue and the next run resumes
 * the same container instead of creating a second one.
 */
const POLL_INTERVAL_MS = 4_000;
const POLL_TIMEOUT_MS = 3 * 60_000;

/**
 * A post stuck mid-publish for this long belongs to a run that died (a
 * function killed at its time limit, a laptop closed). The next run may take
 * it over, again reusing the saved container.
 */
const STALE_CLAIM_MS = 15 * 60_000;

export class PublishUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PublishUnavailableError';
  }
}

/** Another run (a second click, the cron) already holds this post. */
export class PublishConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PublishConflictError';
  }
}

/** Instagram is still processing the video; the next run picks it up. */
export class PublishPendingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PublishPendingError';
  }
}

async function setPost(id: number, values: Partial<ScheduledPost>) {
  await db
    .update(scheduledPosts)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(scheduledPosts.id, id));
}

/**
 * The public token for a post's media URLs, minted once and stored. Only
 * the row that carries it can be served by /api/media/public.
 */
async function ensurePublicToken(post: ScheduledPost): Promise<string> {
  if (post.publicToken) return post.publicToken;
  const token = randomBytes(24).toString('base64url');
  await setPost(post.id, { publicToken: token });
  post.publicToken = token;
  return token;
}

async function loadJob(post: ScheduledPost) {
  if (!post.captionJobId) {
    throw new PublishUnavailableError('This post has no uploaded video attached.');
  }
  const [job] = await db
    .select()
    .from(captionJobs)
    .where(eq(captionJobs.id, post.captionJobId))
    .limit(1);
  if (!job) throw new PublishUnavailableError('The uploaded video for this post is missing.');
  return job;
}

async function uploadToFal(filePath: string, name: string, type: string): Promise<string> {
  const env = getEnv();
  const { fal } = await import('@fal-ai/client');
  fal.config({ credentials: env.FAL_KEY });
  const buffer = await readFile(filePath);
  return fal.storage.upload(new File([new Uint8Array(buffer)], name, { type }));
}

function noHostError() {
  return new PublishUnavailableError(
    'Publishing needs somewhere public to host the video, because Meta fetches it rather ' +
      'than accepting an upload. Set APP_URL to this server\'s public https address, or ' +
      'ENABLE_FAL=true and FAL_KEY.',
  );
}

/**
 * Puts the video somewhere Meta can reach. Returns the existing URL if one
 * was already set, so a retry does not re-upload it.
 *
 * With APP_URL on public https (the always-on server) Meta fetches it from
 * this server's /api/media/public route; otherwise it goes to fal storage.
 */
export async function hostVideo(post: ScheduledPost): Promise<string> {
  if (post.videoUrl) return post.videoUrl;

  const job = await loadJob(post);
  const filePath = await publishableVideoPath(job);
  // Fail here, with a clear message, rather than in Meta's fetch.
  await stat(filePath).catch(() => {
    throw new PublishUnavailableError('The uploaded video file is missing from disk.');
  });

  const origin = getPublicOrigin();
  let url: string;
  if (origin) {
    const token = await ensurePublicToken(post);
    const extension = path.extname(filePath).toLowerCase() || '.mp4';
    url = `${origin}/api/media/public/${token}${extension}`;
  } else if (getFeatureFlags().fal) {
    url = await uploadToFal(filePath, path.basename(filePath), 'video/mp4');
  } else {
    throw noHostError();
  }

  await setPost(post.id, { videoUrl: url });
  post.videoUrl = url;
  return url;
}

/** Same as hostVideo, for the optional cover. Null when the post has none. */
export async function hostCover(post: ScheduledPost): Promise<string | null> {
  if (!post.coverPath) return null;
  if (post.coverUrl) return post.coverUrl;

  const job = await loadJob(post);
  const filePath = coverPathFor(job.id, post.coverPath);
  const exists = filePath ? await stat(filePath).then(() => true, () => false) : false;
  if (!filePath || !exists) {
    throw new PublishUnavailableError(
      'The cover image for this post is missing from disk. Remove it or upload it again.',
    );
  }

  const origin = getPublicOrigin();
  let url: string;
  if (origin) {
    const token = await ensurePublicToken(post);
    url = `${origin}/api/media/public/${token}-cover.jpg`;
  } else if (getFeatureFlags().fal) {
    url = await uploadToFal(filePath, 'cover.jpg', 'image/jpeg');
  } else {
    throw noHostError();
  }

  await setPost(post.id, { coverUrl: url });
  post.coverUrl = url;
  return url;
}

type ContainerStatus = 'IN_PROGRESS' | 'FINISHED' | 'ERROR' | 'EXPIRED' | 'PUBLISHED';

/** Container rejected for good; a retry must create a fresh one. */
class DeadContainerError extends Error {}

/**
 * Resolves FINISHED (ready to publish) or PUBLISHED (an earlier run published
 * it but died before recording that).
 */
async function pollContainer(
  containerId: string,
  accessToken: string,
): Promise<'FINISHED' | 'PUBLISHED'> {
  const deadline = Date.now() + POLL_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const res = await graph<{ status_code?: ContainerStatus; status?: string }>(
      containerId,
      { fields: 'status_code,status' },
      accessToken,
    );

    if (res.status_code === 'FINISHED' || res.status_code === 'PUBLISHED') return res.status_code;
    if (res.status_code === 'ERROR' || res.status_code === 'EXPIRED') {
      throw new DeadContainerError(`Instagram rejected the video: ${res.status ?? res.status_code}`);
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }

  throw new PublishPendingError(
    'Instagram is still processing the video. It stays queued and the next run resumes it.',
  );
}

/**
 * Publishes one queued post. Irreversible — this puts a reel on the account.
 *
 * Each step records its progress before the next begins, so a crash between
 * container creation and publish resumes rather than creating a second
 * container and risking a duplicate post.
 */
export async function publishPost(
  postId: number,
  /** The cron passes true: it already won the row through claimPost. */
  opts: { claimed?: boolean } = {},
): Promise<{ mediaId: string | null; permalink: string | null }> {
  const [existing] = await db.select().from(scheduledPosts).where(eq(scheduledPosts.id, postId)).limit(1);
  if (!existing) throw new PublishUnavailableError('No such queued post.');
  if (existing.status === 'published') {
    throw new PublishUnavailableError('That post has already been published.');
  }

  const token = await requireToken();

  // Claim in the same statement that checks the status, so a double click or
  // a cron run landing alongside "publish now" cannot both get past here.
  const [post] = await db
    .update(scheduledPosts)
    .set({
      status: 'uploading',
      error: null,
      attempts: sql`${scheduledPosts.attempts} + 1`,
      updatedAt: new Date(),
    })
    .where(
      opts.claimed
        ? eq(scheduledPosts.id, postId)
        : and(
            eq(scheduledPosts.id, postId),
            inArray(scheduledPosts.status, ['draft', 'scheduled', 'failed']),
          ),
    )
    .returning();
  if (!post) throw new PublishConflictError('That post is already being published.');

  try {
    const videoUrl = await hostVideo(post);
    const coverUrl = await hostCover(post);

    // Reuse an existing container so a retry cannot double-post.
    let containerId = post.containerId;
    if (!containerId) {
      const created = await graph<{ id: string }>(
        `${token.igUserId}/media`,
        {
          media_type: 'REELS',
          video_url: videoUrl,
          // Omitted when unset, and Instagram picks a frame as before.
          cover_url: coverUrl ?? undefined,
          caption: post.caption,
          share_to_feed: post.shareToFeed ? 'true' : 'false',
        },
        token.accessToken,
        { method: 'POST' },
      );
      containerId = created.id;
      await setPost(post.id, { containerId, status: 'processing' });
    } else {
      await setPost(post.id, { status: 'processing' });
    }

    if ((await pollContainer(containerId, token.accessToken)) === 'PUBLISHED') {
      // Already live; publishing the container again would fail or duplicate.
      await setPost(post.id, { status: 'published', publishedAt: new Date(), error: null });
      return { mediaId: post.publishedMediaId, permalink: post.permalink };
    }

    const published = await graph<{ id: string }>(
      `${token.igUserId}/media_publish`,
      { creation_id: containerId },
      token.accessToken,
      { method: 'POST' },
    );

    const detail = await graph<{ permalink?: string }>(
      published.id,
      { fields: 'permalink' },
      token.accessToken,
    ).catch(() => ({ permalink: undefined }));

    await setPost(post.id, {
      status: 'published',
      publishedMediaId: published.id,
      permalink: detail.permalink ?? null,
      publishedAt: new Date(),
      error: null,
    });

    return { mediaId: published.id, permalink: detail.permalink ?? null };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (e instanceof PublishPendingError) {
      // Back in the queue, container id kept: the next run resumes it.
      // A "publish now" has no time of its own; give it one so the queue
      // sees it.
      await setPost(post.id, {
        status: 'scheduled',
        error: message,
        scheduledFor: post.scheduledFor ?? new Date(),
      });
    } else if (e instanceof DeadContainerError) {
      // Drop the dead container so a retry creates a new one.
      await setPost(post.id, { status: 'failed', error: message, containerId: null });
    } else {
      await setPost(post.id, { status: 'failed', error: message });
    }
    throw e;
  }
}

/** Mid-publish rows whose run has evidently died. */
function staleClaim(now: Date) {
  return and(
    inArray(scheduledPosts.status, ['uploading', 'processing']),
    lt(scheduledPosts.updatedAt, new Date(now.getTime() - STALE_CLAIM_MS)),
  );
}

/** Queued posts whose time has come, plus any abandoned mid-publish. */
export async function getDuePosts(now = new Date()) {
  return db
    .select()
    .from(scheduledPosts)
    .where(
      and(
        isNotNull(scheduledPosts.scheduledFor),
        lte(scheduledPosts.scheduledFor, now),
        or(eq(scheduledPosts.status, 'scheduled'), staleClaim(now)),
      ),
    );
}

/**
 * Takes a post for this run. Several things can fire the queue — the GitHub
 * Action, a Vercel cron, the in-app scheduler on a long-running server — and
 * without a claim two of them could each publish the same reel. The
 * conditional update means exactly one wins.
 */
async function claimPost(id: number, now = new Date()): Promise<boolean> {
  const won = await db
    .update(scheduledPosts)
    .set({ status: 'uploading', updatedAt: now })
    .where(
      and(eq(scheduledPosts.id, id), or(eq(scheduledPosts.status, 'scheduled'), staleClaim(now))),
    )
    .returning({ id: scheduledPosts.id });
  return won.length > 0;
}

export type PublishRunResult = {
  considered: number;
  published: number;
  failed: number;
  /** Still processing at Instagram; resumed by the next run. */
  pending: number;
  results: { id: number; ok: boolean; error?: string; permalink?: string | null }[];
};

/**
 * Fires everything due. Called by the cron, never speculatively — each post
 * in this queue was explicitly scheduled by a person.
 */
export async function runScheduledPublishes(): Promise<PublishRunResult> {
  const due = await getDuePosts();
  const results: PublishRunResult['results'] = [];
  let published = 0;
  let failed = 0;
  let pending = 0;

  for (const post of due) {
    if (!(await claimPost(post.id))) continue; // another run has it
    try {
      const result = await publishPost(post.id, { claimed: true });
      results.push({ id: post.id, ok: true, permalink: result.permalink });
      published += 1;
    } catch (e) {
      results.push({ id: post.id, ok: false, error: e instanceof Error ? e.message : String(e) });
      if (e instanceof PublishPendingError) pending += 1;
      else failed += 1;
    }
  }

  return { considered: due.length, published, failed, pending, results };
}

export { or };
