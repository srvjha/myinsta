import 'server-only';
import { randomBytes, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { captionJobs, type CaptionJob } from '@/lib/db/schema';
import { jobDir, MEDIA_ROOT, probe, toCoverJpeg } from '@/lib/video/ffmpeg';

/** Instagram tops out around 4 GB, but a reel this app handles is far smaller. */
export const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

export const ACCEPTED_TYPES = ['video/mp4', 'video/quicktime', 'video/x-m4v', 'video/webm'];

/**
 * Streams the upload to disk rather than buffering it. A 100 MB reel read
 * into memory on a serverless-shaped handler is how this falls over.
 */
export async function saveUpload(input: {
  stream: ReadableStream<Uint8Array>;
  originalName: string;
  contentType: string | null;
  /** Content-Length, when the client sent one. */
  declaredBytes?: number | null;
}): Promise<CaptionJob> {
  if (input.declaredBytes && input.declaredBytes > MAX_UPLOAD_BYTES) {
    throw new Error(tooBig(input.declaredBytes));
  }

  const id = randomUUID();
  const dir = await jobDir(id);
  const extension = path.extname(input.originalName) || '.mp4';
  const sourcePath = path.join(dir, `source${extension}`);

  // Any failure before the row exists would orphan the job dir, so it goes.
  try {
    // Content-Length can be absent or wrong, so the cap is enforced on the
    // bytes actually streamed, not after the whole body is on disk.
    let seen = 0;
    const cap = new Transform({
      transform(chunk: Buffer, _enc, done) {
        seen += chunk.length;
        if (seen > MAX_UPLOAD_BYTES) done(new Error(tooBig(seen)));
        else done(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(input.stream as never), cap, createWriteStream(sourcePath));

    const { size } = await stat(sourcePath);

    /**
     * A short body is the dangerous case, because a truncated MP4 still probes
     * cleanly: the header at the front describes the whole video, so the job
     * looks healthy and only falls over later with an unrelated-sounding error.
     * Refuse it at the door instead.
     */
    if (input.declaredBytes && size < input.declaredBytes) {
      throw new Error(
        `Only ${(size / 1024 / 1024).toFixed(1)} MB of ${(input.declaredBytes / 1024 / 1024).toFixed(1)} MB ` +
          'arrived, so the file is incomplete. Nothing was saved — try the upload again.',
      );
    }

    const meta = await probe(sourcePath);

    const [row] = await db
      .insert(captionJobs)
      .values({
        id,
        originalName: input.originalName,
        status: 'uploaded',
        width: meta.width,
        height: meta.height,
        fps: String(meta.fps),
        durationSeconds: String(meta.durationSeconds),
        sourceBytes: size,
      })
      .returning();

    return row;
  } catch (e) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
    throw e;
  }
}

function tooBig(bytes: number) {
  return `That file is ${(bytes / 1024 / 1024).toFixed(0)} MB; the limit is 500 MB.`;
}

export function sourcePathFor(job: CaptionJob) {
  const extension = path.extname(job.originalName ?? '.mp4') || '.mp4';
  return path.join(MEDIA_ROOT, job.id, `source${extension}`);
}

/**
 * The file that gets published. Jobs from before the caption editor was
 * removed may still have a burned-in render, and a post queued with one
 * should publish it; everything else publishes the upload as-is.
 */
export async function publishableVideoPath(job: CaptionJob): Promise<string> {
  const rendered = path.join(MEDIA_ROOT, job.id, 'captioned.mp4');
  try {
    await stat(rendered);
    return rendered;
  } catch {
    return sourcePathFor(job);
  }
}

/* ------------------------------------------------------------------ *
 * Reels cover image
 * ------------------------------------------------------------------ */

/** Instagram's documented cap for a Reels cover. */
export const MAX_COVER_BYTES = 8 * 1024 * 1024;

/**
 * The only cover file names that exist. Each upload gets a fresh name, so a
 * queued post keeps the cover it was scheduled with even if the picker is
 * used again on the same reel.
 */
const COVER_FILE_RE = /^cover-[a-f0-9]{12}\.jpg$/;

export function isCoverFileName(name: string): boolean {
  return COVER_FILE_RE.test(name);
}

/** Absolute path of a cover, or null for anything that is not a cover name. */
export function coverPathFor(jobId: string, fileName: string): string | null {
  if (!isCoverFileName(fileName)) return null;
  return path.join(MEDIA_ROOT, jobId, fileName);
}

function sniffImage(bytes: Uint8Array): 'jpg' | 'png' | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  return null;
}

/**
 * Stores a JPEG or PNG next to the job's video as `cover-<hex>.jpg`. The
 * type is read from the bytes, not trusted from the header, and every cover
 * is re-encoded to JPEG, which is what Instagram documents for cover_url.
 */
export async function saveCover(job: CaptionJob, bytes: Uint8Array): Promise<string> {
  if (bytes.byteLength === 0) throw new Error('That image is empty.');
  if (bytes.byteLength > MAX_COVER_BYTES) {
    throw new Error(
      `That image is ${(bytes.byteLength / 1024 / 1024).toFixed(1)} MB; Instagram allows 8 MB.`,
    );
  }
  const kind = sniffImage(bytes);
  if (!kind) throw new Error('Covers must be a JPG or PNG.');

  const dir = await jobDir(job.id);
  const fileName = `cover-${randomBytes(6).toString('hex')}.jpg`;
  const upload = path.join(dir, `${fileName}.upload.${kind}`);
  try {
    await writeFile(upload, bytes);
    await toCoverJpeg(upload, path.join(dir, fileName));
  } finally {
    await rm(upload, { force: true }).catch(() => {});
  }
  return fileName;
}

export async function getJob(id: string): Promise<CaptionJob | null> {
  const [row] = await db.select().from(captionJobs).where(eq(captionJobs.id, id)).limit(1);
  return row ?? null;
}

