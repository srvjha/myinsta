import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { scheduledPosts } from '@/lib/db/schema';
import { coverPathFor, getJob, publishableVideoPath } from '@/lib/captions/pipeline';
import { serveFile } from '@/lib/serve-file';

export const runtime = 'nodejs';

/**
 * Public media for Instagram to fetch while creating a Reels container.
 *
 *   /api/media/public/<token>.mp4        the reel
 *   /api/media/public/<token>-cover.jpg  its cover
 *
 * Unauthenticated on purpose (Meta cannot sign in; see middleware). The token
 * is a random 32-character id stored on one scheduled post and is the only
 * input: the file on disk is resolved from that row, never from the URL, so
 * nothing outside a queued post's own media can be reached. Published and
 * cancelled posts stop resolving.
 */
const FILE_RE = /^([A-Za-z0-9_-]{32})(?:(-cover)\.jpg|\.(?:mp4|mov|m4v|webm))$/;

const HEADERS = {
  'cache-control': 'private, no-store',
  'x-robots-tag': 'noindex',
};

function notFound() {
  return Response.json({ error: 'Not found.' }, { status: 404 });
}

export async function GET(req: Request, context: { params: Promise<unknown> }) {
  const { file } = (await context.params) as { file: string };
  const match = FILE_RE.exec(file);
  if (!match) return notFound();
  const [, token, cover] = match;

  const [post] = await db
    .select()
    .from(scheduledPosts)
    .where(eq(scheduledPosts.publicToken, token))
    .limit(1);
  if (!post?.captionJobId || post.status === 'published' || post.status === 'cancelled') {
    return notFound();
  }

  if (cover) {
    const filePath = post.coverPath ? coverPathFor(post.captionJobId, post.coverPath) : null;
    if (!filePath) return notFound();
    return serveFile(req, filePath, 'image/jpeg', HEADERS);
  }

  const job = await getJob(post.captionJobId);
  if (!job) return notFound();
  return serveFile(req, await publishableVideoPath(job), 'video/mp4', HEADERS);
}
