import { isAuthenticated, unauthorized } from '@/lib/auth';
import { getJob, sourcePathFor } from '@/lib/captions/pipeline';
import { serveFile } from '@/lib/serve-file';

export const runtime = 'nodejs';

/**
 * Serves an uploaded reel back for the preview. Supports range requests so
 * the browser can seek without pulling the whole file.
 */
export async function GET(req: Request, context: { params: Promise<unknown> }) {
  if (!(await isAuthenticated())) return unauthorized();

  const { id } = (await context.params) as { id: string };
  const job = await getJob(id);
  if (!job) return Response.json({ error: 'No such job.' }, { status: 404 });

  // Labelled mp4 whatever the container: browsers play an H.264 .mov that
  // way, and refuse it as video/quicktime.
  return serveFile(req, sourcePathFor(job), 'video/mp4');
}
