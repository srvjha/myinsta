import 'server-only';

/**
 * Reel duration, read out of the MP4 itself.
 *
 * The Graph API exposes no duration field for media — `duration`,
 * `video_duration` and friends are silently dropped from the response rather
 * than erroring, which is why the brief treats duration as manual entry. But
 * the API does hand us `media_url`, and every MP4 carries its duration in the
 * `mvhd` atom inside `moov`. A couple of range requests read it without
 * downloading the video: a 13 MB reel costs about 64 KB.
 *
 * This matters because `watch_through_rate` is undefined without it, and an
 * average watch time of 13s means nothing until you know whether the clip was
 * 25 seconds or 158.
 */

const HEAD_BYTES = 96 * 1024;
const TAIL_BYTES = 256 * 1024;

export type DurationResult = {
  seconds: number | null;
  /** 'head' | 'tail' | null — where moov was found, useful when debugging. */
  source: 'head' | 'tail' | null;
  error: string | null;
};

function parseMvhd(buf: Buffer): number | null {
  const index = buf.indexOf('mvhd');
  if (index === -1) return null;

  // mvhd payload starts after the 4-byte type: version(1) flags(3) then
  // creation/modification times, timescale, duration. Widths differ by version.
  const version = buf.readUInt8(index + 4);
  try {
    const timescale = version === 1 ? buf.readUInt32BE(index + 24) : buf.readUInt32BE(index + 16);
    const duration =
      version === 1 ? Number(buf.readBigUInt64BE(index + 28)) : buf.readUInt32BE(index + 20);

    if (!timescale || !Number.isFinite(duration)) return null;
    const seconds = duration / timescale;
    // Sanity bounds: a reel is not 0 seconds and not four hours.
    if (seconds <= 0 || seconds > 14_400) return null;
    return Number(seconds.toFixed(2));
  } catch {
    return null;
  }
}

async function range(url: string, header: string): Promise<Buffer | null> {
  const res = await fetch(url, { headers: { range: header }, cache: 'no-store' });
  if (!res.ok && res.status !== 206) return null;
  return Buffer.from(await res.arrayBuffer());
}

/**
 * `media_url` is signed and short-lived, so this must run inside the same
 * ingest that fetched it. Returns null rather than throwing — a missing
 * duration must never abort an ingest.
 */
export async function readVideoDuration(mediaUrl: string): Promise<DurationResult> {
  try {
    const head = await range(mediaUrl, `bytes=0-${HEAD_BYTES - 1}`);
    if (!head) return { seconds: null, source: null, error: 'range request rejected' };

    const fromHead = parseMvhd(head);
    if (fromHead !== null) return { seconds: fromHead, source: 'head', error: null };

    // Faststart files put moov up front; the rest put it after mdat.
    const total = Number(
      (await fetch(mediaUrl, { method: 'HEAD', cache: 'no-store' })).headers.get(
        'content-length',
      ) ?? 0,
    );
    if (!total || total <= HEAD_BYTES) {
      return { seconds: null, source: null, error: 'mvhd not found and no tail to read' };
    }

    const start = Math.max(0, total - TAIL_BYTES);
    const tail = await range(mediaUrl, `bytes=${start}-${total - 1}`);
    if (!tail) return { seconds: null, source: null, error: 'tail range request rejected' };

    const fromTail = parseMvhd(tail);
    return fromTail !== null
      ? { seconds: fromTail, source: 'tail', error: null }
      : { seconds: null, source: null, error: 'mvhd not found in head or tail' };
  } catch (e) {
    return { seconds: null, source: null, error: e instanceof Error ? e.message : String(e) };
  }
}
