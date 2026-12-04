import { checkCronAuth, unauthorized } from '@/lib/auth';
import { runScheduledPublishes } from '@/lib/ig/publish';

export const runtime = 'nodejs';
/**
 * 300s is the most Vercel Hobby allows (Pro allows 800). A reel whose
 * container is still processing when time runs out is not failed: it goes
 * back in the queue with its container id kept, and the next run resumes it.
 */
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/**
 * Fires posts whose scheduled time has passed.
 *
 * Meta has no scheduling API, so the timer is ours. Every post this touches
 * was explicitly scheduled by a person; nothing is published speculatively.
 */
export async function POST(req: Request) {
  if (!checkCronAuth(req)) return unauthorized();

  try {
    const result = await runScheduledPublishes();
    return Response.json(result, { status: result.failed > 0 ? 207 : 200 });
  } catch (e) {
    return Response.json(
      { ok: false, error: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    );
  }
}

export async function GET(req: Request) {
  return POST(req);
}
