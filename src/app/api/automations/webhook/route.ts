import { isAuthenticated, unauthorized } from '@/lib/auth';
import { checkSubscription, getWebhookStatus, subscribeAccount } from '@/lib/automations/webhook';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Webhook health for the Automations page. */
export async function GET() {
  if (!(await isAuthenticated())) return unauthorized();
  return Response.json(await getWebhookStatus());
}

/**
 * `{ action: 'subscribe' }` turns delivery on for this account;
 * `{ action: 'check' }` only re-reads what Meta has on record.
 */
export async function POST(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();
  const body = (await req.json().catch(() => ({}))) as { action?: string };

  try {
    const subscription =
      body.action === 'subscribe' ? await subscribeAccount() : await checkSubscription();
    return Response.json(
      { ok: subscription.ok, subscription, status: await getWebhookStatus() },
      { status: subscription.ok ? 200 : 502 },
    );
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
