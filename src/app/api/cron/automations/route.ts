import { checkCronAuth, unauthorized } from '@/lib/auth';
import { runAutomations } from '@/lib/automations/runner';
import { pruneWebhookEvents } from '@/lib/automations/webhook';

export const runtime = 'nodejs';
// Vercel Hobby's ceiling with fluid compute; a sweep normally takes seconds.
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/**
 * Polls comments and the mailbox and answers matching ones. Only rules that
 * are both active and out of dry run can send; everything else matches and
 * logs. With webhooks configured this is the safety net for missed
 * deliveries — the shared claim in dm_sends means it never repeats a send the
 * webhook already made.
 */
export async function POST(req: Request) {
  if (!checkCronAuth(req)) return unauthorized();

  try {
    const summary = await runAutomations();
    await pruneWebhookEvents().catch(() => {});
    const failed = summary.automations.some((a) => a.failed > 0);
    return Response.json(summary, { status: failed ? 207 : 200 });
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
