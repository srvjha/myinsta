import { isAuthenticated, unauthorized } from '@/lib/auth';
import { coverPathFor, getJob, MAX_COVER_BYTES, saveCover } from '@/lib/captions/pipeline';
import { serveFile } from '@/lib/serve-file';
import { ensureFfmpeg, FfmpegMissingError } from '@/lib/video/ffmpeg';

export const runtime = 'nodejs';

/**
 * POST ?job=<id> with a JPG or PNG body: stores it as the reel's cover and
 * returns its file name, which the schedule call passes back.
 */
export async function POST(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();

  const jobId = new URL(req.url).searchParams.get('job') ?? '';
  const job = jobId ? await getJob(jobId) : null;
  if (!job) return Response.json({ error: 'Upload the reel first.' }, { status: 404 });

  const declared = Number(req.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_COVER_BYTES) {
    return Response.json({ error: 'Covers are capped at 8 MB.' }, { status: 413 });
  }

  try {
    await ensureFfmpeg();
  } catch (e) {
    if (e instanceof FfmpegMissingError) return Response.json({ error: e.message }, { status: 503 });
    throw e;
  }

  try {
    const bytes = new Uint8Array(await req.arrayBuffer());
    const file = await saveCover(job, bytes);
    return Response.json({ ok: true, file });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}

/** GET ?job=<id>&file=cover-<hex>.jpg — the stored cover, for previews. */
export async function GET(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();

  const params = new URL(req.url).searchParams;
  const job = await getJob(params.get('job') ?? '');
  const filePath = job ? coverPathFor(job.id, params.get('file') ?? '') : null;
  if (!filePath) return Response.json({ error: 'No such cover.' }, { status: 404 });

  return serveFile(req, filePath, 'image/jpeg', { 'cache-control': 'private, max-age=86400' });
}
