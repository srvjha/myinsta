import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { media } from '@/lib/db/schema';
import { isAuthenticated, unauthorized } from '@/lib/auth';

export const runtime = 'nodejs';

const THUMB_DIR = path.join(process.cwd(), '.media', 'thumbs');

/**
 * Caches post thumbnails to disk.
 *
 * Instagram's thumbnail_url is signed and expires within hours, so the URL
 * stored at ingest is dead by the time anyone opens the dashboard. Fetching
 * once and keeping the bytes is the only way these stay visible — and it
 * keeps the CDN out of the page's request path entirely.
 */
export async function GET(_req: Request, context: { params: Promise<unknown> }) {
  if (!(await isAuthenticated())) return unauthorized();

  const { id } = (await context.params) as { id: string };
  // The id comes from the URL, so it must never reach the filesystem raw.
  const safe = createHash('sha256').update(id).digest('hex').slice(0, 32);
  const cached = path.join(THUMB_DIR, `${safe}.jpg`);

  try {
    const bytes = await readFile(cached);
    return new Response(new Uint8Array(bytes), {
      headers: {
        'content-type': 'image/jpeg',
        'cache-control': 'private, max-age=604800, immutable',
      },
    });
  } catch {
    // Not cached yet — fall through and fetch it.
  }

  const [row] = await db
    .select({ thumbnailUrl: media.thumbnailUrl })
    .from(media)
    .where(eq(media.id, id))
    .limit(1);

  if (!row?.thumbnailUrl) {
    return Response.json({ error: 'No thumbnail recorded for this post.' }, { status: 404 });
  }

  const upstream = await fetch(row.thumbnailUrl, { cache: 'no-store' });
  if (!upstream.ok) {
    // The signed URL has expired. The next ingest refreshes it.
    return Response.json(
      { error: 'Instagram’s thumbnail URL has expired. Run an ingest to refresh it.' },
      { status: 410 },
    );
  }

  const buffer = Buffer.from(await upstream.arrayBuffer());
  await mkdir(THUMB_DIR, { recursive: true });
  await writeFile(cached, buffer);

  return new Response(new Uint8Array(buffer), {
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'image/jpeg',
      'cache-control': 'private, max-age=604800, immutable',
    },
  });
}
