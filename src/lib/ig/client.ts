import { getEnv } from '@/lib/env';

export const DEPRECATED_METRICS = [
  'impressions',
  'video_views',
  'profile_views',
  'website_clicks',
  'phone_call_clicks',
  'email_contacts',
  'text_message_clicks',
] as const;

/** Metrics the brief asks for, per scope. Probed before use. */
export const REEL_METRICS = [
  'views',
  'reach',
  'saved',
  'shares',
  'likes',
  'comments',
  'reposts',
  'reels_skip_rate',
  'ig_reels_avg_watch_time',
  'ig_reels_video_view_total_time',
] as const;

export const FEED_METRICS = [
  'views',
  'reach',
  'saved',
  'shares',
  'likes',
  'comments',
  'total_interactions',
] as const;

export const STORY_METRICS = ['views', 'reach', 'replies', 'shares', 'total_interactions'] as const;

export const ACCOUNT_METRICS = [
  'reach',
  'views',
  'accounts_engaged',
  'total_interactions',
  'profile_links_taps',
] as const;

export const DEMOGRAPHIC_BREAKDOWNS = ['city', 'country', 'age', 'gender'] as const;

export type GraphError = {
  message: string;
  type?: string;
  code?: number;
  error_subcode?: number;
};

export class IgError extends Error {
  readonly status: number;
  readonly graph?: GraphError;
  /** True when retrying later may succeed (rate limit, transient 5xx). */
  readonly retryable: boolean;

  constructor(message: string, status: number, graph?: GraphError) {
    super(message);
    this.name = 'IgError';
    this.status = status;
    this.graph = graph;
    // 4 = app rate limit, 17 = user rate limit, 1/2 = unknown/transient.
    const code = graph?.code;
    this.retryable = status >= 500 || code === 4 || code === 17 || code === 1 || code === 2;
  }
}

function baseUrl() {
  return `https://graph.instagram.com/${getEnv().IG_API_VERSION}`;
}

/**
 * Rate-limit accounting.
 *
 * Instagram allows roughly 200 calls per hour per user. Nothing in the API
 * tells you how close you are until it refuses, so calls are counted here and
 * the last hour is kept — enough to show headroom and to let a manual refresh
 * decline rather than burn the budget.
 */
const RATE_WINDOW_MS = 60 * 60 * 1000;
export const RATE_LIMIT_PER_HOUR = 200;

declare global {
  var __igCallTimes: number[] | undefined;
}

function recordCall() {
  const now = Date.now();
  const times = (globalThis.__igCallTimes ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  times.push(now);
  globalThis.__igCallTimes = times;
}

export function getRateUsage() {
  const now = Date.now();
  const times = (globalThis.__igCallTimes ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  globalThis.__igCallTimes = times;
  return {
    used: times.length,
    limit: RATE_LIMIT_PER_HOUR,
    remaining: Math.max(0, RATE_LIMIT_PER_HOUR - times.length),
    /** When the oldest call in the window ages out. */
    resetsAt: times.length ? new Date(times[0] + RATE_WINDOW_MS) : null,
  };
}

/** Raw Graph call. Throws IgError; callers decide whether to degrade. */
export async function graph<T = unknown>(
  path: string,
  params: Record<string, string | number | undefined>,
  accessToken: string,
  opts: { method?: 'GET' | 'POST' } = {},
): Promise<T> {
  const url = new URL(`${baseUrl()}/${path.replace(/^\//, '')}`);
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') query.set(k, String(v));
  }
  query.set('access_token', accessToken);
  // Writes (container creation, media_publish) must be POST. Their params go
  // in a form body: a 2,200-char caption can outgrow a URL.
  const post = opts.method === 'POST';
  if (!post) url.search = query.toString();

  recordCall();
  const res = await fetch(url, {
    method: post ? 'POST' : 'GET',
    body: post ? query : undefined,
    headers: { accept: 'application/json' },
    cache: 'no-store',
    // A hung Graph call used to hold a webhook's whole budget.
    signal: AbortSignal.timeout(20_000),
  });

  const text = await res.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new IgError(`Non-JSON response from Graph API (${res.status})`, res.status);
  }

  if (!res.ok) {
    const err = (json as { error?: GraphError }).error;
    throw new IgError(err?.message ?? `Graph API error ${res.status}`, res.status, err);
  }
  return json as T;
}

/**
 * Never let one dead metric kill an ingest. Returns null on failure and
 * hands the error back so the run log can record it.
 */
export async function graphSafe<T>(
  path: string,
  params: Record<string, string | number | undefined>,
  accessToken: string,
): Promise<{ data: T | null; error: string | null; retryable: boolean }> {
  try {
    const data = await graph<T>(path, params, accessToken);
    return { data, error: null, retryable: false };
  } catch (e) {
    const err = e instanceof IgError ? e : new IgError(String(e), 0);
    return { data: null, error: err.message, retryable: err.retryable };
  }
}

/* ------------------------------------------------------------------ *
 * Shapes
 * ------------------------------------------------------------------ */
export type InsightValue = { value: number | Record<string, number>; end_time?: string };
export type InsightEntry = {
  name: string;
  period?: string;
  title?: string;
  values?: InsightValue[];
  total_value?: { value?: number; breakdowns?: unknown[] };
};
export type InsightsPayload = { data?: InsightEntry[] };

export type MediaNode = {
  id: string;
  caption?: string;
  media_type?: string;
  media_product_type?: string;
  permalink?: string;
  timestamp?: string;
  thumbnail_url?: string;
  media_url?: string;
  like_count?: number;
  comments_count?: number;
  insights?: InsightsPayload;
};

/** Pull one number out of either the `values` or `total_value` shape. */
export function readInsight(entries: InsightEntry[] | undefined, name: string): number | null {
  const entry = entries?.find((e) => e.name === name);
  if (!entry) return null;
  const total = entry.total_value?.value;
  if (typeof total === 'number') return total;
  // period=day can return several days, oldest first; the latest is wanted.
  // Lifetime metrics have a single value, so this is the same for them.
  const latest = entry.values?.at(-1)?.value;
  return typeof latest === 'number' ? latest : null;
}

/**
 * The single most common bug in Instagram analytics code:
 * ig_reels_avg_watch_time is milliseconds.
 */
export function msToSeconds(ms: number | null): number | null {
  return ms === null ? null : Number((ms / 1000).toFixed(3));
}

/**
 * `reels_skip_rate` comes back as a percentage (41.4 means 41.4%), not the
 * 0..1 fraction the brief documents. Normalised here so every consumer —
 * thresholds, medians, chart axes — works in one unit. Values already in
 * 0..1 are left alone, so re-running against a changed API stays safe.
 */
export function normaliseRate(value: number | null): number | null {
  if (value === null) return null;
  if (value < 0) return null;
  return Number((value > 1 ? value / 100 : value).toFixed(4));
}

/**
 * Batched media list. Collapses the N+1 insight calls into one request,
 * which matters because the limit is roughly 200 calls per hour per user.
 */
export async function fetchMediaPage(
  igUserId: string,
  accessToken: string,
  opts: { limit?: number; after?: string; insightMetrics?: readonly string[] } = {},
) {
  const metrics = (opts.insightMetrics ?? ['views', 'reach', 'saved', 'shares', 'total_interactions'])
    .join(',');
  const fields = [
    'id',
    'caption',
    'media_type',
    'media_product_type',
    'permalink',
    'timestamp',
    'thumbnail_url',
    'media_url',
    'like_count',
    'comments_count',
    // `{data}` returns only each insight's id — the sub-selection has to name
    // the fields. `{name,values}` is the shape that carries the numbers;
    // `total_value` comes back undefined on this edge.
    `insights.metric(${metrics}){name,values}`,
  ].join(',');

  return graph<{ data: MediaNode[]; paging?: { cursors?: { after?: string }; next?: string } }>(
    `${igUserId}/media`,
    { fields, limit: opts.limit ?? 50, after: opts.after },
    accessToken,
  );
}

/** Per-media insights, used for reel-only metrics the batch call omits. */
export async function fetchMediaInsights(
  mediaId: string,
  metrics: readonly string[],
  accessToken: string,
) {
  return graphSafe<InsightsPayload>(
    `${mediaId}/insights`,
    { metric: metrics.join(',') },
    accessToken,
  );
}

/**
 * Account-level metrics split across two request shapes, and Meta returns 200
 * while silently omitting anything asked for with the wrong one. Asking for
 * `views` with only `period=day` yields an empty `data` array and no error,
 * which reads as "unsupported" unless you know to retry as `total_value`.
 */
export const ACCOUNT_VARIANTS = ['total_value', 'period_day'] as const;
export type AccountVariant = (typeof ACCOUNT_VARIANTS)[number];

export async function fetchAccountInsights(
  igUserId: string,
  metrics: readonly string[],
  accessToken: string,
  opts: {
    since?: number;
    until?: number;
    period?: string;
    variant?: AccountVariant;
  } = {},
) {
  const variant = opts.variant ?? 'total_value';
  return graphSafe<InsightsPayload>(
    `${igUserId}/insights`,
    {
      metric: metrics.join(','),
      period: opts.period ?? 'day',
      metric_type: variant === 'total_value' ? 'total_value' : undefined,
      since: opts.since,
      until: opts.until,
    },
    accessToken,
  );
}

/**
 * Profile-level fields. followers_count is a plain field here rather than a
 * period-bound insight, and profile_picture_url comes back as a signed CDN
 * URL that expires within hours — so it is cached on our side, like the post
 * thumbnails.
 */
export async function fetchFollowerCount(igUserId: string, accessToken: string) {
  return graphSafe<{
    followers_count?: number;
    media_count?: number;
    username?: string;
    name?: string;
    profile_picture_url?: string;
  }>(
    igUserId,
    { fields: 'followers_count,media_count,username,name,profile_picture_url' },
    accessToken,
  );
}

export async function fetchFollowerDemographics(
  igUserId: string,
  breakdown: (typeof DEMOGRAPHIC_BREAKDOWNS)[number],
  accessToken: string,
) {
  return graphSafe<InsightsPayload>(
    `${igUserId}/insights`,
    {
      metric: 'follower_demographics',
      period: 'lifetime',
      metric_type: 'total_value',
      breakdown,
      timeframe: 'this_month',
    },
    accessToken,
  );
}

/* ------------------------------------------------------------------ *
 * Sending.
 *
 * Every outbound message goes through `postMessage`: one keep-alive POST
 * with a hard timeout, and one quick retry when Meta answers with a
 * transient error (5xx, or codes 1/2/4/17). A network error used to throw
 * straight out of the runner and leave a claimed-but-unsent row behind; here
 * it comes back as an ordinary failure the caller records.
 * ------------------------------------------------------------------ */

const SEND_TIMEOUT_MS = 10_000;
const RETRY_DELAY_MS = 400;

export type SendResult =
  | { ok: true; messageId: string | null; recipientId: string | null }
  | { ok: false; error: string };

function isTransient(status: number, err?: GraphError) {
  const code = err?.code;
  return status >= 500 || status === 429 || code === 1 || code === 2 || code === 4 || code === 17;
}

async function postMessage(
  igUserId: string,
  payload: Record<string, unknown>,
  accessToken: string,
  label: string,
): Promise<SendResult> {
  const url = `${baseUrl()}/${igUserId}/messages`;
  const body = JSON.stringify({ ...payload, access_token: accessToken });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let status = 0;
    let parsed: { error?: GraphError; message_id?: string; recipient_id?: string } = {};
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        cache: 'no-store',
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      status = res.status;
      parsed = (await res.json().catch(() => ({}))) as typeof parsed;
      if (res.ok) {
        return { ok: true, messageId: parsed.message_id ?? null, recipientId: parsed.recipient_id ?? null };
      }
      if (attempt === 0 && isTransient(status, parsed.error)) {
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
        continue;
      }
      return { ok: false, error: parsed.error?.message ?? `${label} failed (${status})` };
    } catch (e) {
      // Timeout or network failure: Meta never answered, so one retry.
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
        continue;
      }
      return { ok: false, error: `${label} failed: ${e instanceof Error ? e.message : String(e)}` };
    }
  }
  return { ok: false, error: `${label} failed` };
}

/* ------------------------------------------------------------------ *
 * Comments and private replies
 * ------------------------------------------------------------------ */

export type CommentNode = {
  id: string;
  text?: string;
  timestamp?: string;
  username?: string;
  from?: { id?: string; username?: string };
  replies?: { data?: { id: string }[] };
};

/**
 * Comments on one post, newest first. `from` is only populated for accounts
 * that have messaged you or are otherwise visible to the app, so `username`
 * is the field to rely on.
 */
export async function fetchComments(mediaId: string, accessToken: string, limit = 50) {
  return graphSafe<{ data?: CommentNode[] }>(
    `${mediaId}/comments`,
    { fields: 'id,text,timestamp,username,from{id,username},replies{id}', limit },
    accessToken,
  );
}

/**
 * Private reply — a DM sent in response to a specific comment.
 *
 * Meta allows exactly one per comment, and only within 7 days of it being
 * posted. Both limits are enforced on their side, so a second attempt fails
 * rather than double-messaging, but the caller tracks sends anyway to avoid
 * burning rate limit on calls that cannot succeed.
 */
export async function sendPrivateReply(
  igUserId: string,
  commentId: string,
  text: string,
  accessToken: string,
) {
  return postMessage(
    igUserId,
    { recipient: { comment_id: commentId }, message: { text } },
    accessToken,
    'Private reply',
  );
}

/** Public reply under the comment, so other readers see the exchange worked. */
export async function replyToComment(commentId: string, text: string, accessToken: string) {
  try {
    const res = await fetch(`${baseUrl()}/${commentId}/replies`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ message: text, access_token: accessToken }),
      cache: 'no-store',
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: GraphError; id?: string };
    if (!res.ok) {
      return { ok: false as const, error: body.error?.message ?? `Public reply failed (${res.status})` };
    }
    return { ok: true as const, id: body.id ?? null };
  } catch (e) {
    return { ok: false as const, error: `Public reply failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** Meta's private-reply window. Outside it, the call cannot succeed. */
export const PRIVATE_REPLY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Posts with their comment counts. Used to poll only what has comments, and
 * to tell a genuine "no comments" apart from a missing-scope empty list.
 */
export async function fetchMediaCommentCounts(
  igUserId: string,
  accessToken: string,
  limit = 25,
) {
  return graphSafe<{ data?: { id: string; comments_count?: number }[] }>(
    `${igUserId}/media`,
    { fields: 'id,comments_count', limit },
    accessToken,
  );
}

/* ------------------------------------------------------------------ *
 * Messaging.
 *
 * Everything past the first private reply needs the person's IGSID, which
 * Instagram only hands over once they have written to you — a private reply
 * to a comment is addressed by comment id, not by user. So the sequence is:
 * reply to the comment, then read the mailbox to learn who answered, then
 * message them directly.
 * ------------------------------------------------------------------ */

export type QuickReply = { content_type: 'text'; title: string; payload: string };

/**
 * Private reply carrying a quick-reply button.
 *
 * The button is the opt-in: the link is only delivered after they press it,
 * which is both Meta's own guidance and the thing that keeps the reply out of
 * the message-request folder.
 */
export async function sendPrivateReplyWithButtons(
  igUserId: string,
  commentId: string,
  text: string,
  quickReplies: QuickReply[],
  accessToken: string,
) {
  return postMessage(
    igUserId,
    {
      recipient: { comment_id: commentId },
      // Meta caps quick replies at 13.
      message: { text, quick_replies: quickReplies.slice(0, 13) },
    },
    accessToken,
    'Private reply',
  );
}

export type TemplateButton =
  | { type: 'postback'; title: string; payload: string }
  | { type: 'web_url'; title: string; url: string };

/** Who a message goes to: the author of a comment (a private reply), or an IGSID. */
export type MessageRecipient = { comment_id: string } | { id: string };

/** Meta's limits for a button template. */
export const TEMPLATE_TEXT_MAX = 640;
export const BUTTON_TITLE_MAX = 20;

/**
 * A message with its buttons inside the bubble (Instagram's button template),
 * rather than quick-reply pills floating above the composer. A postback
 * button comes back as a `messaging_postbacks` webhook; a web_url button
 * opens the link.
 */
export async function sendButtonTemplate(
  igUserId: string,
  recipient: MessageRecipient,
  text: string,
  buttons: TemplateButton[],
  accessToken: string,
) {
  return postMessage(
    igUserId,
    {
      recipient,
      message: {
        attachment: {
          type: 'template',
          payload: {
            template_type: 'button',
            text: text.slice(0, TEMPLATE_TEXT_MAX),
            buttons: buttons.slice(0, 3).map((b) => ({ ...b, title: b.title.slice(0, BUTTON_TITLE_MAX) })),
          },
        },
      },
    },
    accessToken,
    'Template message',
  );
}

/** Direct message to someone who has already written to you. */
export async function sendDirectMessage(
  igUserId: string,
  igsid: string,
  text: string,
  accessToken: string,
) {
  return postMessage(igUserId, { recipient: { id: igsid }, message: { text } }, accessToken, 'DM');
}

export type ConversationMessage = {
  id: string;
  created_time?: string;
  from?: { id?: string; username?: string };
  to?: { data?: { id?: string; username?: string }[] };
  message?: string;
  /** Present when the message is a story reply or a story mention. */
  story?: { mention?: { link?: string; id?: string }; reply_to?: { link?: string; id?: string } };
};

export type ConversationNode = {
  id: string;
  updated_time?: string;
  messages?: { data?: ConversationMessage[] };
};

/**
 * Recent conversations with their last few messages.
 *
 * The fallback for the `messages` webhook: it catches anything a delivery
 * missed, and it is the only path on a laptop with no public URL.
 */
export async function fetchConversations(igUserId: string, accessToken: string, limit = 30) {
  return graphSafe<{ data?: ConversationNode[] }>(
    `${igUserId}/conversations`,
    {
      fields: `id,updated_time,messages.limit(8){id,created_time,from,to,message,story}`,
      limit,
    },
    accessToken,
  );
}

/**
 * Whether this person follows the account.
 *
 * `is_user_follow_business` is the only supported way to check, and it is only
 * readable for someone already in the mailbox — which is why the follow gate
 * can only run after they have tapped.
 */
export async function fetchMessagingUser(igsid: string, accessToken: string) {
  return graphSafe<{
    id?: string;
    username?: string;
    name?: string;
    profile_pic?: string;
    is_user_follow_business?: boolean;
    is_business_follow_user?: boolean;
  }>(igsid, { fields: 'name,username,profile_pic,is_user_follow_business' }, accessToken);
}

/* ------------------------------------------------------------------ *
 * Webhooks.
 *
 * Saving a Callback URL in the Meta dashboard only tells Meta where to send
 * events. The account itself also has to be subscribed, per field, with its
 * own token — until then nothing arrives, and nothing says why.
 * ------------------------------------------------------------------ */

/** The fields the automations runner acts on. */
export const WEBHOOK_FIELDS = ['comments', 'messages', 'messaging_postbacks'] as const;

/** Turns delivery on for this account. Meta answers `{ success: true }`. */
export async function subscribeWebhookFields(
  accessToken: string,
  fields: readonly string[] = WEBHOOK_FIELDS,
) {
  const url = new URL(`${baseUrl()}/me/subscribed_apps`);
  url.searchParams.set('subscribed_fields', fields.join(','));
  url.searchParams.set('access_token', accessToken);

  recordCall();
  const res = await fetch(url, { method: 'POST', cache: 'no-store' });
  const body = (await res.json().catch(() => ({}))) as { success?: boolean; error?: GraphError };
  if (!res.ok || !body.success) {
    return { ok: false as const, error: body.error?.message ?? `Subscribe failed (${res.status})` };
  }
  return { ok: true as const };
}

/** Which fields this account currently delivers to the app. */
export async function fetchWebhookSubscription(accessToken: string) {
  const res = await graphSafe<{
    data?: { id?: string; name?: string; subscribed_fields?: string[] }[];
  }>('me/subscribed_apps', {}, accessToken);
  if (res.error) return { ok: false as const, error: res.error };
  const fields = [...new Set((res.data?.data ?? []).flatMap((app) => app.subscribed_fields ?? []))];
  return { ok: true as const, fields };
}

/** When a post went up. Used to bind a "next post" rule from a webhook. */
export async function fetchMediaTimestamp(mediaId: string, accessToken: string) {
  const res = await graphSafe<{ timestamp?: string }>(mediaId, { fields: 'timestamp' }, accessToken);
  return res.data?.timestamp ? new Date(res.data.timestamp) : null;
}
