import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isAuthenticated, unauthorized } from '@/lib/auth';
import { getProfile } from '@/lib/profile';

export const runtime = 'nodejs';

const DIR = path.join(process.cwd(), '.media', 'profile');

/**
 * The account's profile picture, cached on disk.
 *
 * Instagram signs this URL and expires it within hours, so the one stored at
 * ingest is dead by the time anyone opens the app. The cache key is a hash of
 * the URL, so a changed profile picture fetches fresh while an unchanged one
 * is served from disk forever.
 */
export async function GET() {
  if (!(await isAuthenticated())) return unauthorized();

  const profile = await getProfile();
  if (!profile?.pictureUrl) {
    return Response.json(
      { error: 'No profile picture recorded yet. Run an ingest.' },
      { status: 404 },
    );
  }

  const key = createHash('sha256').update(profile.pictureUrl).digest('hex').slice(0, 32);
  const cached = path.join(DIR, `${key}.jpg`);

  try {
    const bytes = await readFile(cached);
    return new Response(new Uint8Array(bytes), {
      headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400' },
    });
  } catch {
    // Not cached yet.
  }

  const upstream = await fetch(profile.pictureUrl, { cache: 'no-store' });
  if (!upstream.ok) {
    return Response.json(
      { error: 'Instagram’s picture URL has expired. Run an ingest to refresh it.' },
      { status: 410 },
    );
  }

  const buffer = Buffer.from(await upstream.arrayBuffer());
  await mkdir(DIR, { recursive: true });
  await writeFile(cached, buffer);

  return new Response(new Uint8Array(buffer), {
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'image/jpeg',
      'cache-control': 'private, max-age=86400',
    },
  });
}
