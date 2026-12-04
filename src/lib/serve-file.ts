import 'server-only';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';

/**
 * Streams a file from disk, honouring a single byte range so a video can be
 * seeked (and fetched in parts) without pulling the whole thing.
 */
export async function serveFile(
  req: Request,
  filePath: string,
  contentType: string,
  extraHeaders: Record<string, string> = {},
): Promise<Response> {
  let size: number;
  try {
    ({ size } = await stat(filePath));
  } catch {
    return Response.json({ error: 'Not found.' }, { status: 404 });
  }

  const range = req.headers.get('range');
  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    const start = match?.[1] ? Number(match[1]) : 0;
    const end = match?.[2] ? Math.min(Number(match[2]), size - 1) : size - 1;

    if (start >= size || start > end) {
      return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    }

    const stream = Readable.toWeb(
      createReadStream(filePath, { start, end }),
    ) as ReadableStream<Uint8Array>;

    return new Response(stream, {
      status: 206,
      headers: {
        ...extraHeaders,
        'content-type': contentType,
        'content-length': String(end - start + 1),
        'content-range': `bytes ${start}-${end}/${size}`,
        'accept-ranges': 'bytes',
      },
    });
  }

  const stream = Readable.toWeb(createReadStream(filePath)) as ReadableStream<Uint8Array>;
  return new Response(stream, {
    headers: {
      ...extraHeaders,
      'content-type': contentType,
      'content-length': String(size),
      'accept-ranges': 'bytes',
    },
  });
}

