import { stat } from 'node:fs/promises';
import { z } from 'zod';
import { and, desc, eq, notInArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import { scheduledPosts } from '@/lib/db/schema';
import { isAuthenticated, unauthorized } from '@/lib/auth';
import { coverPathFor } from '@/lib/captions/pipeline';
import { PublishConflictError, publishPost, PublishUnavailableError } from '@/lib/ig/publish';

export const runtime = 'nodejs';
export const maxDuration = 600;

const createSchema = z.object({
  captionJobId: z.string().min(1),
  caption: z.string().min(1).max(2200),
  hashtags: z.array(z.string()).max(30).default([]),
  /** ISO string. Omit to keep it a draft. */
  scheduledFor: z.string().datetime().nullish(),
  commentKeyword: z.string().max(20).nullish(),
  shareToFeed: z.boolean().default(true),
  /** File name returned by POST /api/captions/cover for this job. */
  coverFile: z.string().max(64).nullish(),
});

const patchSchema = z.object({
  id: z.number().int(),
  caption: z.string().min(1).max(2200).optional(),
  hashtags: z.array(z.string()).max(30).optional(),
  scheduledFor: z.string().datetime().nullish(),
  status: z.enum(['draft', 'scheduled', 'cancelled']).optional(),
  commentKeyword: z.string().max(20).nullish(),
});

export async function GET() {
  if (!(await isAuthenticated())) return unauthorized();
  const rows = await db.select().from(scheduledPosts).orderBy(desc(scheduledPosts.createdAt)).limit(50);
  return Response.json({ ok: true, posts: rows });
}

export async function POST(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: 'Invalid post.', issues: parsed.error.issues }, { status: 400 });
  }

  const { scheduledFor, coverFile, ...rest } = parsed.data;
  const when = scheduledFor ? new Date(scheduledFor) : null;

  // Only a cover that exists in this job's folder, under a name the cover
  // route minted, can be attached.
  let coverPath: string | null = null;
  if (coverFile) {
    const filePath = coverPathFor(rest.captionJobId, coverFile);
    const exists = filePath ? await stat(filePath).then(() => true, () => false) : false;
    if (!exists) {
      return Response.json({ error: 'That cover image is missing. Pick it again.' }, { status: 400 });
    }
    coverPath = coverFile;
  }

  if (when && when.getTime() < Date.now() - 60_000) {
    return Response.json({ error: 'That time is in the past.' }, { status: 400 });
  }

  const [row] = await db
    .insert(scheduledPosts)
    .values({
      ...rest,
      coverPath,
      scheduledFor: when,
      // Nothing fires without an explicit time. A post saved by accident
      // must never end up on the account.
      status: when ? 'scheduled' : 'draft',
    })
    .returning();

  return Response.json({ ok: true, post: row });
}

export async function PATCH(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: 'Invalid update.', issues: parsed.error.issues }, { status: 400 });
  }

  const { id, scheduledFor, ...rest } = parsed.data;
  const when = scheduledFor === undefined ? undefined : scheduledFor ? new Date(scheduledFor) : null;

  if (when && when.getTime() < Date.now() - 60_000) {
    return Response.json({ error: 'That time is in the past.' }, { status: 400 });
  }

  // A live or mid-publish post must not be pushed back into the queue, or the
  // cron would publish it a second time. Checked in the update itself so a
  // publish starting in between cannot slip past.
  const [row] = await db
    .update(scheduledPosts)
    .set({
      ...rest,
      ...(when === undefined ? {} : { scheduledFor: when }),
      ...(when ? { status: 'scheduled' as const } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(scheduledPosts.id, id),
        notInArray(scheduledPosts.status, ['published', 'uploading', 'processing']),
      ),
    )
    .returning();

  if (!row) {
    return Response.json(
      { error: 'That post is published or publishing right now, so it cannot be changed.' },
      { status: 409 },
    );
  }
  return Response.json({ ok: true, post: row });
}

export async function DELETE(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();

  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!Number.isInteger(id)) return Response.json({ error: 'An id is required.' }, { status: 400 });

  const [existing] = await db.select().from(scheduledPosts).where(eq(scheduledPosts.id, id)).limit(1);
  if (existing?.status === 'published') {
    return Response.json(
      { error: 'That post is already live on Instagram. Delete it there, not here.' },
      { status: 400 },
    );
  }

  await db.delete(scheduledPosts).where(eq(scheduledPosts.id, id));
  return Response.json({ ok: true });
}

/**
 * Publish one post immediately.
 *
 * This puts a reel on the account and cannot be undone from here, so it is
 * only ever reached by an explicit action in the UI — nothing calls it on a
 * timer except the cron, which only fires posts a person scheduled.
 */
export async function PUT(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();

  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!Number.isInteger(id)) return Response.json({ error: 'An id is required.' }, { status: 400 });

  try {
    const result = await publishPost(id);
    return Response.json({ ok: true, ...result });
  } catch (e) {
    if (e instanceof PublishUnavailableError) {
      return Response.json({ error: e.message }, { status: 400 });
    }
    if (e instanceof PublishConflictError) {
      return Response.json({ error: e.message }, { status: 409 });
    }
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
