import { isAuthenticated, unauthorized } from '@/lib/auth';
import { ACCEPTED_TYPES, saveUpload } from '@/lib/captions/pipeline';
import { ensureFfmpeg, FfmpegMissingError } from '@/lib/video/ffmpeg';

export const runtime = 'nodejs';
export const maxDuration = 300;

/** The client URI-encodes the name: headers only carry Latin-1. */
function decodeFileName(raw: string | null): string | null {
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export async function POST(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();

  try {
    await ensureFfmpeg();
  } catch (e) {
    if (e instanceof FfmpegMissingError) return Response.json({ error: e.message }, { status: 503 });
    throw e;
  }

  const contentType = req.headers.get('content-type') ?? '';
  const name = decodeFileName(req.headers.get('x-file-name')) ?? 'reel.mp4';

  if (!req.body) return Response.json({ error: 'No file was uploaded.' }, { status: 400 });
  if (contentType && !ACCEPTED_TYPES.some((t) => contentType.startsWith(t))) {
    return Response.json(
      { error: `Unsupported type "${contentType}". Upload an MP4, MOV or WebM.` },
      { status: 415 },
    );
  }

  try {
    const declared = Number(req.headers.get('content-length'));
    const job = await saveUpload({
      stream: req.body,
      originalName: name,
      contentType,
      declaredBytes: Number.isFinite(declared) && declared > 0 ? declared : null,
    });
    return Response.json({ ok: true, job });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
