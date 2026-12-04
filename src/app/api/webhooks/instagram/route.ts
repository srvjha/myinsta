import { after } from 'next/server';
import {
  noteRejectedDelivery,
  processWebhookEvent,
  recordWebhookEvent,
  verifyHandshake,
  verifySignature,
  type WebhookPayload,
} from '@/lib/automations/webhook';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// The response goes back immediately; this is the budget for the work done
// after it (a few Graph calls per event).
export const maxDuration = 60;

/**
 * Instagram webhook endpoint. Public by design — Meta cannot log in — so it
 * is excluded in middleware.ts and authenticates every delivery by its
 * X-Hub-Signature-256 instead.
 *
 * Callback URL: https://<your-app>/api/webhooks/instagram
 * Verify token: the value of IG_WEBHOOK_VERIFY_TOKEN
 */
export async function GET(req: Request) {
  const result = verifyHandshake(new URL(req.url).searchParams);
  if (!result.ok) return new Response(result.error, { status: result.status });
  return new Response(result.challenge, { status: 200, headers: { 'content-type': 'text/plain' } });
}

export async function POST(req: Request) {
  const rawBody = await req.text();
  const header = req.headers.get('x-hub-signature-256');
  const signature = verifySignature(rawBody, header);
  if (!signature.ok) {
    // Only a SIGNED delivery that fails is worth surfacing: that is Meta
    // calling with a secret this deployment does not have. Unsigned requests
    // are just the internet knocking.
    if (header) await noteRejectedDelivery(signature.error);
    return new Response(signature.error, { status: signature.status });
  }

  let payload: WebhookPayload;
  try {
    payload = JSON.parse(rawBody) as WebhookPayload;
  } catch {
    // Signed but unparseable: acknowledge, or Meta retries it for 36 hours.
    return new Response('ignored', { status: 200 });
  }

  // Stored before acknowledging, so a crash after the 200 still leaves a
  // record of what arrived. If even the insert fails, answer 500 and let Meta
  // retry — that is what its retries are for.
  let eventId: number;
  try {
    eventId = await recordWebhookEvent(payload);
  } catch (e) {
    console.error('[webhook] could not store delivery:', e instanceof Error ? e.message : e);
    return new Response('storage unavailable', { status: 500 });
  }

  // Meta wants a fast 200; the rule matching and sending happen after it.
  after(() => processWebhookEvent(eventId, payload));
  return new Response('EVENT_RECEIVED', { status: 200 });
}
