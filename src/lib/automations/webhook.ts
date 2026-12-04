import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { and, desc, eq, gte, lt, sql as raw } from 'drizzle-orm';
import { db } from '@/lib/db';
import { igWebhookEvents } from '@/lib/db/schema';
import { getEnv } from '@/lib/env';
import {
  WEBHOOK_FIELDS,
  fetchWebhookSubscription,
  subscribeWebhookFields,
} from '@/lib/ig/client';
import { requireToken } from '@/lib/ig/token';
import { getSetting, setSetting } from '@/lib/settings';
import { handleCommentEvent, handleMessageEvent, type InboundKind } from './runner';

/**
 * Instagram webhooks (Instagram API with Instagram Login).
 *
 * The route is thin: it checks the signature, stores the delivery, answers
 * 200 and hands the stored row to `processWebhookEvent` after the response.
 * Everything that decides whether to message someone lives in the runner,
 * shared with the poll.
 */

export const WEBHOOK_PATH = '/api/webhooks/instagram';

/* ------------------------------------------------------------------ *
 * Handshake and signature
 * ------------------------------------------------------------------ */

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** GET handshake: echo `hub.challenge` when the verify token matches. */
export function verifyHandshake(params: URLSearchParams):
  | { ok: true; challenge: string }
  | { ok: false; status: number; error: string } {
  const expected = getEnv().IG_WEBHOOK_VERIFY_TOKEN;
  if (!expected) {
    return { ok: false, status: 503, error: 'IG_WEBHOOK_VERIFY_TOKEN is not set on this deployment.' };
  }
  const mode = params.get('hub.mode');
  const token = params.get('hub.verify_token') ?? '';
  const challenge = params.get('hub.challenge') ?? '';
  if (mode !== 'subscribe' || !safeEqual(token, expected)) {
    return { ok: false, status: 403, error: 'Verify token mismatch.' };
  }
  return { ok: true, challenge };
}

/** Every secret a delivery may legitimately be signed with. */
function signingSecrets(): string[] {
  const env = getEnv();
  return [env.IG_APP_SECRET, env.META_APP_SECRET]
    .map((s) => s?.trim())
    .filter((s): s is string => Boolean(s));
}

/**
 * `X-Hub-Signature-256: sha256=<hex>` — HMAC-SHA256 of the raw body. It must
 * be the raw bytes: re-serialising parsed JSON changes escaping and the
 * signature stops matching.
 */
export function verifySignature(rawBody: string, header: string | null):
  | { ok: true }
  | { ok: false; status: number; error: string } {
  const secrets = signingSecrets();
  if (secrets.length === 0) {
    return { ok: false, status: 503, error: 'No app secret configured to verify signatures.' };
  }
  if (!header?.startsWith('sha256=')) {
    return { ok: false, status: 401, error: 'Missing X-Hub-Signature-256.' };
  }
  const given = header.slice('sha256='.length).trim().toLowerCase();
  const valid = secrets.some((secret) =>
    safeEqual(createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex'), given),
  );
  return valid ? { ok: true } : { ok: false, status: 401, error: 'Bad signature.' };
}

/** Remembered so the UI can say "deliveries are arriving but failing the signature check". */
export async function noteRejectedDelivery(reason: string) {
  await setSetting('ig_webhook_rejected', { at: new Date().toISOString(), reason }).catch(() => {});
}

/* ------------------------------------------------------------------ *
 * Payloads
 * ------------------------------------------------------------------ */

type CommentValue = {
  id?: string;
  text?: string;
  parent_id?: string;
  from?: { id?: string; username?: string };
  media?: { id?: string; media_product_type?: string };
};

type MessagingItem = {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: {
    mid?: string;
    text?: string;
    is_echo?: boolean;
    is_deleted?: boolean;
    is_unsupported?: boolean;
    quick_reply?: { payload?: string };
    reply_to?: { story?: { id?: string; url?: string }; mid?: string };
    attachments?: { type?: string; payload?: { url?: string } }[];
  };
  postback?: { mid?: string; title?: string; payload?: string };
};

export type WebhookPayload = {
  object?: string;
  entry?: {
    id?: string;
    time?: number;
    changes?: { field?: string; value?: unknown }[];
    messaging?: MessagingItem[];
  }[];
};

/** The first field in a batch, for the event log. */
export function primaryField(payload: WebhookPayload): string | null {
  for (const entry of payload.entry ?? []) {
    const change = entry.changes?.find((c) => c.field);
    if (change?.field) return change.field;
    const item = entry.messaging?.[0];
    if (item?.postback) return 'messaging_postbacks';
    if (item?.message) return 'messages';
    if (item) return 'messaging';
  }
  return null;
}

export async function recordWebhookEvent(payload: WebhookPayload) {
  const [row] = await db
    .insert(igWebhookEvents)
    .values({ field: primaryField(payload), payload })
    .returning({ id: igWebhookEvents.id });
  return row.id;
}

function messageKind(message: NonNullable<MessagingItem['message']>): InboundKind {
  if (message.attachments?.some((a) => a.type === 'story_mention')) return 'story_mention';
  if (message.reply_to?.story) return 'story_reply';
  return 'dm';
}

/**
 * Runs `fn` over `items` with at most `limit` in flight. A viral post can
 * put dozens of comments in one delivery; one at a time, the last commenter
 * waited for every send before theirs. Claims in `dm_sends` keep concurrent
 * handling safe.
 */
async function eachLimited<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  });
  await Promise.all(workers);
}

const COMMENT_CONCURRENCY = 6;

/** Turns one delivery into runner calls. Returns one line per change. */
async function dispatch(payload: WebhookPayload): Promise<string[]> {
  const lines: string[] = [];
  if (payload.object && payload.object !== 'instagram') {
    return [`ignored object "${payload.object}"`];
  }

  const comments: Parameters<typeof handleCommentEvent>[0][] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== 'comments') {
        lines.push(`${change.field ?? 'unknown'}: not handled`);
        continue;
      }
      const value = (change.value ?? {}) as CommentValue;
      if (!value.id || !value.media?.id) {
        lines.push('comments: missing id or media');
        continue;
      }
      comments.push({
        id: value.id,
        text: value.text ?? '',
        mediaId: value.media.id,
        username: value.from?.username ?? null,
        fromId: value.from?.id ?? null,
        accountId: entry.id ?? null,
        parentId: value.parent_id ?? null,
        timestamp: entry.time ? new Date(entry.time * 1000).toISOString() : null,
      });
    }
  }
  await eachLimited(comments, COMMENT_CONCURRENCY, async (comment) => {
    try {
      lines.push(`comment ${comment.id}: ${await handleCommentEvent(comment)}`);
    } catch (e) {
      // One comment failing must not drop the rest of the batch.
      lines.push(`comment ${comment.id}: error (${e instanceof Error ? e.message : String(e)})`);
    }
  });

  // Messages stay in order: a tap and the text after it belong together.
  for (const entry of payload.entry ?? []) {

    for (const item of entry.messaging ?? []) {
      const from = item.sender?.id;
      const at = item.timestamp ? new Date(item.timestamp) : new Date();

      if (item.postback && from) {
        // The runner only sends quick replies, but a postback carrying our
        // payload is treated as the same tap.
        const outcome = await handleMessageEvent({
          id: item.postback.mid ?? `postback:${from}:${item.timestamp ?? Date.now()}`,
          from,
          text: item.postback.title ?? '',
          at,
          kind: 'dm',
          quickReplyPayload: item.postback.payload ?? null,
        });
        lines.push(`postback from ${from}: ${outcome.result}${outcome.error ? ` (${outcome.error})` : ''}`);
        continue;
      }

      const message = item.message;
      if (message?.is_echo) {
        lines.push(`message ${message.mid ?? '?'}: echo of our own`);
        continue;
      }
      if (!message || !from || !message.mid) {
        lines.push('messaging: not a message');
        continue;
      }
      if (message.is_deleted || message.is_unsupported) {
        lines.push(`message ${message.mid}: deleted or unsupported`);
        continue;
      }
      const kind = messageKind(message);
      if (!message.text && kind !== 'story_mention' && !message.quick_reply) {
        lines.push(`message ${message.mid}: no text`);
        continue;
      }

      const outcome = await handleMessageEvent({
        id: message.mid,
        from,
        text: message.text ?? '',
        at,
        kind,
        quickReplyPayload: message.quick_reply?.payload ?? null,
      });
      lines.push(
        `message ${message.mid} (${kind}): ${outcome.result}${outcome.error ? ` (${outcome.error})` : ''}`,
      );
    }
  }
  return lines;
}

/**
 * Runs after the 200 has gone back. A failure here is recorded on the event
 * row; the poll will still pick the comment or message up on its next pass,
 * which is the point of keeping it.
 */
export async function processWebhookEvent(eventId: number, payload: WebhookPayload) {
  try {
    const lines = await dispatch(payload);
    const handled = lines.some((l) => !/not handled|ignored object/.test(l));
    await db
      .update(igWebhookEvents)
      .set({
        status: handled ? 'processed' : 'ignored',
        summary: lines.join('\n').slice(0, 4000),
        processedAt: new Date(),
      })
      .where(eq(igWebhookEvents.id, eventId));
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('[webhook] processing failed:', message);
    await db
      .update(igWebhookEvents)
      .set({ status: 'failed', error: message.slice(0, 2000), processedAt: new Date() })
      .where(eq(igWebhookEvents.id, eventId));
  }
}

/** Two weeks of deliveries is plenty to debug with. */
export async function pruneWebhookEvents(days = 14) {
  await db
    .delete(igWebhookEvents)
    .where(lt(igWebhookEvents.receivedAt, new Date(Date.now() - days * 86_400_000)));
}

/* ------------------------------------------------------------------ *
 * Subscription and status
 * ------------------------------------------------------------------ */

export type SubscriptionRecord = {
  ok: boolean;
  fields: string[];
  error: string | null;
  checkedAt: string;
};

const SUBSCRIPTION_KEY = 'ig_webhook_subscription';

/** Subscribes this account to the fields the runner handles, then re-reads. */
export async function subscribeAccount(): Promise<SubscriptionRecord> {
  const token = await requireToken();
  const res = await subscribeWebhookFields(token.accessToken, WEBHOOK_FIELDS);
  if (!res.ok) {
    const record = { ok: false, fields: [], error: res.error, checkedAt: new Date().toISOString() };
    await setSetting(SUBSCRIPTION_KEY, record);
    return record;
  }
  return checkSubscription();
}

/** Asks Meta which fields this account delivers, and remembers the answer. */
export async function checkSubscription(): Promise<SubscriptionRecord> {
  const token = await requireToken();
  const res = await fetchWebhookSubscription(token.accessToken);
  const record: SubscriptionRecord = res.ok
    ? { ok: true, fields: res.fields, error: null, checkedAt: new Date().toISOString() }
    : { ok: false, fields: [], error: res.error, checkedAt: new Date().toISOString() };
  await setSetting(SUBSCRIPTION_KEY, record);
  return record;
}

export type WebhookStatus = {
  callbackPath: string;
  callbackUrl: string | null;
  verifyTokenSet: boolean;
  secretSet: boolean;
  subscription: SubscriptionRecord | null;
  /** Fields the runner needs that the account is not subscribed to. */
  missingFields: string[];
  lastReceivedAt: string | null;
  lastField: string | null;
  lastStatus: string | null;
  lastSummary: string | null;
  received24h: number;
  failed24h: number;
  rejected: { at: string; reason: string } | null;
};

/** Everything the Automations page shows about webhook health. Never throws. */
export async function getWebhookStatus(): Promise<WebhookStatus> {
  const env = getEnv();
  const since = new Date(Date.now() - 86_400_000);

  const [latest, counts, subscription, rejected] = await Promise.all([
    db
      .select()
      .from(igWebhookEvents)
      .orderBy(desc(igWebhookEvents.receivedAt))
      .limit(1)
      .then((rows) => rows[0] ?? null)
      .catch(() => null),
    db
      .select({
        total: raw<number>`count(*)::int`,
        failed: raw<number>`count(*) filter (where ${igWebhookEvents.status} = 'failed')::int`,
      })
      .from(igWebhookEvents)
      .where(and(gte(igWebhookEvents.receivedAt, since)))
      .then((rows) => rows[0] ?? { total: 0, failed: 0 })
      .catch(() => ({ total: 0, failed: 0 })),
    getSetting<SubscriptionRecord | null>(SUBSCRIPTION_KEY, null).catch(() => null),
    getSetting<{ at: string; reason: string } | null>('ig_webhook_rejected', null).catch(() => null),
  ]);

  const subscribed = new Set(subscription?.fields ?? []);
  const appUrl = env.APP_URL?.replace(/\/$/, '') ?? null;

  return {
    callbackPath: WEBHOOK_PATH,
    callbackUrl: appUrl ? `${appUrl}${WEBHOOK_PATH}` : null,
    verifyTokenSet: Boolean(env.IG_WEBHOOK_VERIFY_TOKEN),
    secretSet: signingSecrets().length > 0,
    subscription,
    missingFields: subscription?.ok ? WEBHOOK_FIELDS.filter((f) => !subscribed.has(f)) : [...WEBHOOK_FIELDS],
    lastReceivedAt: latest?.receivedAt?.toISOString() ?? null,
    lastField: latest?.field ?? null,
    lastStatus: latest?.status ?? null,
    lastSummary: latest?.summary ?? latest?.error ?? null,
    received24h: counts.total,
    failed24h: counts.failed,
    rejected:
      rejected && (!latest || new Date(rejected.at) > latest.receivedAt) ? rejected : null,
  };
}
