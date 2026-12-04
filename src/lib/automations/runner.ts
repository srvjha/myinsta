import 'server-only';
import { and, desc, eq, gte, inArray, isNull, isNotNull, or, sql as raw } from 'drizzle-orm';
import { db } from '@/lib/db';
import { dmAutomations, dmSends, media, type DmAutomation } from '@/lib/db/schema';
import {
  PRIVATE_REPLY_WINDOW_MS,
  fetchComments,
  fetchConversations,
  fetchMediaCommentCounts,
  fetchMediaTimestamp,
  fetchMessagingUser,
  replyToComment,
  sendDirectMessage,
  sendPrivateReply,
  sendPrivateReplyWithButtons,
  sendButtonTemplate,
  type CommentNode,
  type MessageRecipient,
  type SendResult,
  type ConversationMessage,
} from '@/lib/ig/client';
import { requireToken, type TokenState } from '@/lib/ig/token';
import { getProfile } from '@/lib/profile';

/**
 * Whether a comment came from the account itself. The token's user_id and
 * the id Instagram puts on the account's own comments are different ids for
 * the same account, so the username is the reliable check; ids are compared
 * as well for when the username is unknown.
 */
async function isOwnComment(
  from: { id?: string | null; username?: string | null },
  token: TokenState,
  accountId?: string | null,
): Promise<boolean> {
  if (from.id && (from.id === token.igUserId || from.id === accountId)) return true;
  if (!from.username) return false;
  const own = await ownUsername();
  return own !== null && from.username.toLowerCase() === own.toLowerCase();
}

/** The handle barely ever changes; reading it per comment was a query per comment. */
let ownUsernameCache: { value: string | null; at: number } | null = null;
async function ownUsername(): Promise<string | null> {
  if (ownUsernameCache && Date.now() - ownUsernameCache.at < 5 * 60_000) return ownUsernameCache.value;
  const value = (await getProfile().catch(() => null))?.username ?? null;
  ownUsernameCache = { value, at: Date.now() };
  return value;
}

/**
 * The automations runner.
 *
 * Two things feed it: the webhook (one event at a time, seconds after it
 * happens) and the poll (a sweep of recent comments and the mailbox, every
 * half hour). Both go through the same two per-event functions below —
 * `processComment` and `processInboundMessage` — so a rule behaves the same
 * whichever path saw the comment first.
 *
 * Double sends are prevented in the database, not by timing: every comment
 * or message is CLAIMED in `dm_sends` (unique on `comment_id`) before anything
 * goes out, and only the path that wins the insert sends. The second-stage
 * steps (a tap, a follow-up) are claimed the same way, with a conditional
 * update that only one caller can win.
 */

export type AutomationOutcome = {
  automationId: number;
  name: string;
  considered: number;
  matched: number;
  sent: number;
  dryRun: number;
  skipped: number;
  failed: number;
  errors: string[];
};

export type RunSummary = {
  automations: AutomationOutcome[];
  totalSent: number;
  totalDryRun: number;
  /** Second-stage work the mailbox poll did: taps answered, follow-ups sent. */
  delivered: number;
  followUps: number;
  /** Mailbox-level problems, which belong to no single rule. */
  errors: string[];
};

/** What happened to one event against one rule. */
export type EventResult =
  | 'unmatched'
  | 'duplicate'
  | 'sent'
  | 'dry-run'
  | 'skipped-window'
  | 'skipped-cap'
  | 'failed';

/** Instagram's standard messaging window. A DM outside it is refused. */
const MESSAGING_WINDOW_MS = 24 * 60 * 60 * 1000;

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** `keywords` is the source of truth; `keyword` is the legacy single value. */
export function keywordsOf(rule: Pick<DmAutomation, 'keyword' | 'keywords'>): string[] {
  const list = (rule.keywords ?? []).filter((k) => k.trim());
  return list.length > 0 ? list : [rule.keyword].filter(Boolean);
}

function matches(text: string, rule: DmAutomation): boolean {
  if (rule.matchType === 'any') return true;
  const haystack = text.toLowerCase().trim();

  return keywordsOf(rule).some((raw_) => {
    const needle = raw_.toLowerCase().trim();
    if (!needle) return false;
    if (rule.matchType === 'exact') return haystack === needle;
    // Word boundaries, so a "PDF" rule does not fire on "PDFs" and a "date"
    // rule does not fire on "update".
    return new RegExp(`(^|[^a-z0-9])${escapeRegex(needle)}([^a-z0-9]|$)`, 'i').test(haystack);
  });
}

/**
 * The delivered message, with the link appended.
 *
 * Variants rotate by send count: an identical message to a hundred accounts is
 * the pattern spam filters are built to find, and the cost of avoiding it is
 * writing the same sentence three ways.
 */
function messageBody(rule: DmAutomation, rotation: number): string {
  const pool = [rule.dmText, ...((rule.dmVariants ?? []).filter((v) => v.trim()))];
  return pool[rotation % pool.length] ?? rule.dmText;
}

/** The label on the link button inside the final message. */
const LINK_BUTTON = 'Open link';
/** The opening button when the rule leaves it blank. */
const DEFAULT_OPENING_BUTTON = 'Send me the link';

/**
 * The payload message: the text with an "Open link" button inside the bubble.
 * If Meta refuses the template, the same content goes out as plain text with
 * the URL, so a delivery is never lost to formatting.
 */
async function sendPayloadMessage(
  rule: DmAutomation,
  rotation: number,
  igUserId: string,
  recipient: MessageRecipient,
  accessToken: string,
): Promise<SendResult> {
  const body = messageBody(rule, rotation);
  if (rule.link) {
    const sent = await sendButtonTemplate(
      igUserId,
      recipient,
      body,
      [{ type: 'web_url', title: LINK_BUTTON, url: rule.link }],
      accessToken,
    );
    if (sent.ok) return sent;
    console.warn(`[automations] link button refused, sending plain text: ${sent.error}`);
  }
  const text = rule.link ? `${body}\n\n${rule.link}` : body;
  return 'comment_id' in recipient
    ? sendPrivateReply(igUserId, recipient.comment_id, text, accessToken)
    : sendDirectMessage(igUserId, recipient.id, text, accessToken);
}

/**
 * The opening private reply with its button inside the bubble. Falls back to
 * a quick-reply pill if Meta refuses the template; both carry the same
 * payload, so a tap on either is recognised.
 */
async function sendOpening(rule: DmAutomation, commentId: string, token: TokenState) {
  const text = rule.openingText?.trim() || 'Thanks for your comment. Tap below and I will send you the link.';
  const title = (rule.openingButton?.trim() || DEFAULT_OPENING_BUTTON).slice(0, 20);
  const payload = `automation:${rule.id}`;
  const template = await sendButtonTemplate(
    token.igUserId,
    { comment_id: commentId },
    text,
    [{ type: 'postback', title, payload }],
    token.accessToken,
  );
  if (template.ok) return template;
  console.warn(`[automations] opening button refused, sending a quick reply: ${template.error}`);
  return sendPrivateReplyWithButtons(
    token.igUserId,
    commentId,
    text,
    [{ content_type: 'text', title, payload }],
    token.accessToken,
  );
}

/**
 * Sends so far for a rule: today (for the cap) and in total (for rotating
 * variants). One query rather than two, because it sits between the claim
 * and the send on every message.
 */
async function sendCounts(automationId: number): Promise<{ today: number; total: number }> {
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const [row] = await db
    .select({
      today: raw<number>`count(*) filter (where ${dmSends.createdAt} >= ${startOfDay.toISOString()}::timestamptz)::int`,
      total: raw<number>`count(*)::int`,
    })
    .from(dmSends)
    .where(and(eq(dmSends.automationId, automationId), eq(dmSends.status, 'sent')));
  return { today: row?.today ?? 0, total: row?.total ?? 0 };
}

/**
 * Which posts a rule watches.
 *
 * `next` is the one that needs work: it means "the first thing published
 * after I saved this rule", and the post it refers to does not exist yet at
 * save time. It is resolved here, on the first run that finds a post newer
 * than the rule, and then written back so the rule stops being ambiguous.
 *
 * Resolution deliberately happens on this side rather than at publish time:
 * `media_id` is a foreign key into `media`, and a post Instagram has just
 * accepted is not in that table until the next ingest.
 */
async function targetsFor(rule: DmAutomation): Promise<string[] | null> {
  if (rule.targetMode === 'specific') {
    const ids = (rule.mediaIds ?? []).filter(Boolean);
    if (ids.length > 0) return ids;
    return rule.mediaId ? [rule.mediaId] : [];
  }

  if (rule.targetMode === 'next') {
    if (rule.mediaId) return [rule.mediaId];

    const [newest] = await db
      .select({ id: media.id })
      .from(media)
      .where(rule.createdAt ? gte(media.publishedAt, rule.createdAt) : undefined)
      .orderBy(desc(media.publishedAt))
      .limit(1);
    if (!newest) return [];

    await db
      .update(dmAutomations)
      .set({ mediaId: newest.id, mediaIds: [newest.id], updatedAt: new Date() })
      .where(eq(dmAutomations.id, rule.id));
    return [newest.id];
  }

  return null; // 'all' — resolved from the most recent posts.
}

const RECENT_POSTS = 15;

async function recentMediaIds(): Promise<string[]> {
  const rows = await db
    .select({ id: media.id })
    .from(media)
    .orderBy(desc(media.publishedAt))
    .limit(RECENT_POSTS);
  return rows.map((r) => r.id);
}

async function isKnownMedia(mediaId: string): Promise<boolean> {
  const [row] = await db.select({ id: media.id }).from(media).where(eq(media.id, mediaId)).limit(1);
  return Boolean(row);
}

/**
 * The media facts one event needs, read at most once however many rules ask.
 * With twenty rules on "every recent post", the old code ran the same two
 * queries twenty times before the first message could go out.
 */
type MediaLookup = { recent: () => Promise<string[]>; known: () => Promise<boolean> };

function mediaLookup(mediaId: string): MediaLookup {
  let recent: Promise<string[]> | null = null;
  let known: Promise<boolean> | null = null;
  return {
    recent: () => (recent ??= recentMediaIds()),
    known: () => (known ??= isKnownMedia(mediaId)),
  };
}

/**
 * Whether a rule watches one specific post — the webhook's version of
 * `targetsFor`. The difference is a post published since the last ingest:
 * the poll cannot see it yet, but a comment webhook can arrive for it within
 * seconds of it going up, and that is exactly the comment a "next post" or
 * "every recent post" rule exists to answer.
 */
async function watchesMedia(
  rule: DmAutomation,
  mediaId: string,
  token: TokenState,
  lookup: MediaLookup = mediaLookup(mediaId),
): Promise<boolean> {
  if (rule.targetMode === 'all') {
    // The recent window, or anything too new to be in the table yet.
    if ((await lookup.recent()).includes(mediaId)) return true;
    return !(await lookup.known());
  }

  const explicit = await targetsFor(rule);
  if (explicit && explicit.includes(mediaId)) return true;

  if (rule.targetMode === 'specific') return false;

  // 'next'
  if (explicit && explicit.length > 0) return false; // already bound elsewhere
  if (await lookup.known()) return false; // known, and not newer than the rule
  const publishedAt = await fetchMediaTimestamp(mediaId, token.accessToken);
  return Boolean(publishedAt && rule.createdAt && publishedAt >= rule.createdAt);
}

/* ------------------------------------------------------------------ *
 * Per-event: one comment against one rule
 * ------------------------------------------------------------------ */

export type CommentInput = {
  id: string;
  text: string;
  mediaId: string;
  username?: string | null;
  /** ISO timestamp, or null when unknown (a webhook means "just now"). */
  timestamp?: string | null;
};

/**
 * Answers one comment for one rule, if it matches. The caller has already
 * decided the rule watches this post.
 */
export async function processComment(
  rule: DmAutomation,
  comment: CommentInput,
  token: TokenState,
  opts: { forceDryRun?: boolean } = {},
): Promise<{ result: EventResult; error?: string }> {
  if (!comment.text || !matches(comment.text, rule)) return { result: 'unmatched' };

  // An inactive rule, or one still in dry run, matches and logs but sends
  // nothing. Dry run is the default for exactly this reason.
  const dryRun = Boolean(opts.forceDryRun) || rule.dryRun || !rule.active;
  const postedAt = comment.timestamp ? new Date(comment.timestamp).getTime() : null;
  const outsideWindow = postedAt !== null && Date.now() - postedAt > PRIVATE_REPLY_WINDOW_MS;

  // Claim first. A conflict means another run — or the webhook — already
  // handled it.
  const claimed = await db
    .insert(dmSends)
    .values({
      automationId: rule.id,
      commentId: comment.id,
      mediaId: comment.mediaId,
      commenterUsername: comment.username ?? null,
      commentText: comment.text.slice(0, 500),
      status: outsideWindow ? 'skipped-window' : dryRun ? 'dry-run' : 'sent',
      stage: rule.openingEnabled ? 'opening' : 'dm',
    })
    .onConflictDoNothing({ target: dmSends.commentId })
    .returning({ id: dmSends.id });

  if (claimed.length === 0) return { result: 'duplicate' };
  const sendId = claimed[0].id;

  if (outsideWindow) return { result: 'skipped-window' };
  if (dryRun) return { result: 'dry-run' };

  // The claim itself is a 'sent' row, so it is already in both counts.
  const counts = await sendCounts(rule.id);
  if (counts.today > rule.dailyCap) {
    await db.update(dmSends).set({ status: 'skipped-cap' }).where(eq(dmSends.id, sendId));
    return { result: 'skipped-cap' };
  }
  const rotation = Math.max(0, counts.total - 1);

  // With an opening step the link is withheld until they tap; without one
  // the payload goes out immediately.
  const result = rule.openingEnabled
    ? await sendOpening(rule, comment.id, token)
    : await sendPayloadMessage(rule, rotation, token.igUserId, { comment_id: comment.id }, token.accessToken);

  if (!result.ok) {
    await db
      .update(dmSends)
      .set({ status: 'failed', error: result.error })
      .where(eq(dmSends.id, sendId));
    return { result: 'failed', error: `${comment.id}: ${result.error}` };
  }

  // Meta answers a private reply with the commenter's IGSID. Keeping it
  // means their tap, reply or follow-up is matched by id straight away,
  // with no username lookup against the Graph API on the way.
  if (result.recipientId) {
    await db.update(dmSends).set({ igsid: result.recipientId }).where(eq(dmSends.id, sendId));
  }

  if (rule.publicReply) {
    const publicResult = await replyToComment(comment.id, rule.publicReply, token.accessToken);
    if (publicResult.ok) {
      await db.update(dmSends).set({ publicReplied: true }).where(eq(dmSends.id, sendId));
    } else {
      return { result: 'sent', error: `public reply ${comment.id}: ${publicResult.error}` };
    }
  }
  return { result: 'sent' };
}

/**
 * A comment from the webhook. Tries each active comment rule that watches
 * the post, and stops at the first one that claims it — the same outcome as
 * the poll, where the unique claim makes every later rule a no-op.
 */
export async function handleCommentEvent(
  comment: CommentInput & { fromId?: string | null; parentId?: string | null; accountId?: string | null },
) {
  // The poll only reads top-level comments; replies are left alone on both
  // paths so the two cannot disagree.
  if (comment.parentId) return 'reply to a comment';

  const [token, rules] = await Promise.all([
    requireToken(),
    db
      .select()
      .from(dmAutomations)
      .where(and(eq(dmAutomations.active, true), eq(dmAutomations.triggerType, 'comment')))
      .orderBy(dmAutomations.id),
  ]);

  // Keyword matching is free; the post checks cost queries. Most comments
  // match no rule, and those now finish without touching the database again.
  const candidates = rules.filter((rule) => comment.text && matches(comment.text, rule));
  if (candidates.length === 0) return 'no rule matched';

  // The account's own replies (including this runner's public replies) come
  // back as comment events too.
  if (await isOwnComment({ id: comment.fromId, username: comment.username }, token, comment.accountId)) {
    return 'own comment';
  }

  const lookup = mediaLookup(comment.mediaId);
  for (const rule of candidates) {
    if (!(await watchesMedia(rule, comment.mediaId, token, lookup))) continue;
    const outcome = await processComment(rule, comment, token);
    if (outcome.result === 'unmatched') continue;
    return `rule ${rule.id}: ${outcome.result}${outcome.error ? ` (${outcome.error})` : ''}`;
  }
  return 'no rule matched';
}

/* ------------------------------------------------------------------ *
 * The poll
 * ------------------------------------------------------------------ */

/**
 * Sweeps recent comments and the mailbox. With webhooks on this is the
 * safety net for anything a delivery missed; without them, it is the only
 * path.
 */
export async function runAutomations(
  opts: { forceDryRun?: boolean; automationId?: number } = {},
): Promise<RunSummary> {
  const token = await requireToken();

  const rules = await db
    .select()
    .from(dmAutomations)
    .where(
      opts.automationId ? eq(dmAutomations.id, opts.automationId) : eq(dmAutomations.active, true),
    );

  const outcomes: AutomationOutcome[] = [];
  const commentCache = new Map<string, CommentNode[]>();

  const commentRules = rules.filter((rule) => rule.triggerType === 'comment');

  // Comment counts up front, from one call. Two uses: skip posts with no
  // comments, and detect the case below where the count is positive but the
  // comments edge comes back empty.
  const counts = new Map<string, number>();
  if (commentRules.length > 0) {
    const countRes = await fetchMediaCommentCounts(token.igUserId, token.accessToken);
    for (const node of countRes.data?.data ?? []) {
      counts.set(node.id, node.comments_count ?? 0);
    }
  }

  /**
   * Meta returns an empty list rather than an error when the token lacks
   * comment access, which reads as "nobody commented" and is the single most
   * confusing failure here. If a post reports comments but none come back,
   * say so plainly.
   */
  const silentlyEmptyPosts = new Set<string>();

  for (const rule of rules) {
    const outcome: AutomationOutcome = {
      automationId: rule.id,
      name: rule.name,
      considered: 0,
      matched: 0,
      sent: 0,
      dryRun: 0,
      skipped: 0,
      failed: 0,
      errors: [],
    };

    // Message-triggered rules are driven by the mailbox poll below, not by
    // the comment sweep.
    if (rule.triggerType !== 'comment') {
      outcomes.push(outcome);
      continue;
    }

    const targets = (await targetsFor(rule)) ?? (await recentMediaIds());

    for (const mediaId of targets) {
      let comments = commentCache.get(mediaId);
      if (!comments) {
        const known = counts.get(mediaId);
        if (known === 0) {
          commentCache.set(mediaId, []);
          continue;
        }

        const res = await fetchComments(mediaId, token.accessToken);
        if (res.error) {
          outcome.errors.push(`${mediaId}: ${res.error}`);
          continue;
        }
        comments = res.data?.data ?? [];
        if (comments.length === 0 && (known ?? 0) > 0) silentlyEmptyPosts.add(mediaId);
        // Drop what is already claimed with one query, instead of one
        // conflicting insert per comment per sweep.
        if (comments.length > 0) {
          const done = await db
            .select({ id: dmSends.commentId })
            .from(dmSends)
            .where(inArray(dmSends.commentId, comments.map((c) => c.id)));
          const claimedIds = new Set(done.map((row) => row.id));
          comments = comments.filter((c) => !claimedIds.has(c.id));
        }
        commentCache.set(mediaId, comments);
      }

      for (const comment of comments) {
        outcome.considered += 1;
        if (!comment.text || !matches(comment.text, rule)) continue;
        // Skip the account's own comments, as the webhook path does.
        if (await isOwnComment({ id: comment.from?.id, username: comment.username ?? comment.from?.username }, token)) {
          continue;
        }

        const { result, error } = await processComment(
          rule,
          {
            id: comment.id,
            text: comment.text ?? '',
            mediaId,
            username: comment.username ?? comment.from?.username ?? null,
            timestamp: comment.timestamp ?? null,
          },
          token,
          { forceDryRun: opts.forceDryRun },
        );
        if (error) outcome.errors.push(error);
        if (result === 'unmatched') continue;
        outcome.matched += 1;
        if (result === 'sent') outcome.sent += 1;
        else if (result === 'dry-run') outcome.dryRun += 1;
        else if (result === 'failed') outcome.failed += 1;
        else if (result === 'skipped-cap' || result === 'skipped-window') outcome.skipped += 1;
      }
    }

    const silentlyEmpty = targets.filter((id) => silentlyEmptyPosts.has(id)).length;
    if (silentlyEmpty > 0 && outcome.considered === 0) {
      outcome.errors.push(
        `Instagram reported comments on ${silentlyEmpty} post(s) but returned none. The access ` +
          'token is missing comment access: add instagram_business_manage_comments to the use ' +
          'case, then REGENERATE the token — scopes are fixed at generation time and adding a ' +
          'permission does not widen an existing token.',
      );
    }

    outcomes.push(outcome);
  }

  // Second stage: answer the people who tapped, chase the ones who went
  // quiet, and fire message-triggered rules. Skipped on a forced dry run,
  // which must never touch anybody, and when no rule could act on it.
  const mailboxUseful = rules.some(
    (r) => r.active && (!r.dryRun || r.triggerType !== 'comment'),
  );
  const mailbox =
    opts.forceDryRun || !mailboxUseful
      ? { delivered: 0, followUps: 0, errors: [] as string[] }
      : await syncMailbox(rules);

  return {
    automations: outcomes,
    totalSent: outcomes.reduce((sum, o) => sum + o.sent, 0),
    totalDryRun: outcomes.reduce((sum, o) => sum + o.dryRun, 0),
    delivered: mailbox.delivered,
    followUps: mailbox.followUps,
    errors: mailbox.errors,
  };
}

/* ------------------------------------------------------------------ *
 * Per-event: one inbound message
 * ------------------------------------------------------------------ */

/** What kind of message arrived. Null when the source cannot tell. */
export type InboundKind = 'dm' | 'story_reply' | 'story_mention';

export type InboundMessage = {
  /** The message id (`mid`). Unique, so it doubles as the claim key. */
  id: string;
  /** The sender's IGSID. */
  from: string;
  username?: string | null;
  text: string;
  at: Date;
  kind: InboundKind | null;
  /** The quick-reply payload, when they tapped a button. */
  quickReplyPayload?: string | null;
};

/**
 * Which message-triggered rules a message can fire. A plain keyword rule
 * answers a keyword wherever it arrives — a DM or a reply to a story — which
 * is what the poll always did; the story rules are narrower.
 */
function ruleAcceptsKind(rule: DmAutomation, kind: InboundKind | null): boolean {
  if (kind === null) return true;
  if (rule.triggerType === 'dm') return kind === 'dm' || kind === 'story_reply';
  if (rule.triggerType === 'story_reply') return kind === 'story_reply';
  if (rule.triggerType === 'mention') return kind === 'story_mention';
  return false;
}

/** `automation:<id>` — what the opening button carries back when tapped. */
function tappedRuleId(payload: string | null | undefined): number | null {
  const m = /^automation:(\d+)$/.exec(payload ?? '');
  return m ? Number(m[1]) : null;
}

/**
 * The open conversation this message belongs to, if any.
 *
 * Only sends from the private-reply window count: a row from weeks ago is not
 * waiting on anything, and treating it as open used to swallow every later
 * keyword DM from the same person. A tap names its rule, so the row for that
 * rule is preferred over whatever was sent to them last.
 *
 * Since the private reply now records the IGSID Meta returns, the id lookup
 * normally hits. The username join (a Graph call) is the fallback for rows
 * sent before that, or when Meta leaves `recipient_id` out.
 */
async function findPending(message: InboundMessage, token: TokenState, tapRuleId: number | null) {
  const recent = gte(dmSends.createdAt, new Date(Date.now() - PRIVATE_REPLY_WINDOW_MS));
  const latest = async (who: ReturnType<typeof eq>) => {
    if (tapRuleId !== null) {
      const [forRule] = await db
        .select()
        .from(dmSends)
        .where(and(who, recent, eq(dmSends.status, 'sent'), eq(dmSends.automationId, tapRuleId)))
        .orderBy(desc(isNull(dmSends.tappedAt)), desc(dmSends.createdAt))
        .limit(1);
      if (forRule) return forRule;
    }
    const [row] = await db
      .select()
      .from(dmSends)
      .where(and(who, recent, eq(dmSends.status, 'sent')))
      .orderBy(desc(dmSends.createdAt))
      .limit(1);
    return row ?? null;
  };

  const byIgsid = await latest(eq(dmSends.igsid, message.from));
  if (byIgsid) return byIgsid;

  let username = message.username ?? null;
  if (!username) {
    const [unjoined] = await db
      .select({ id: dmSends.id })
      .from(dmSends)
      .where(
        and(
          eq(dmSends.status, 'sent'),
          isNull(dmSends.igsid),
          isNotNull(dmSends.commenterUsername),
          recent,
        ),
      )
      .limit(1);
    if (!unjoined) return null;
    const profile = await fetchMessagingUser(message.from, token.accessToken);
    username = profile.data?.username ?? null;
  }
  if (!username) return null;
  return latest(eq(dmSends.commenterUsername, username));
}

/**
 * Moves one inbound message forward: a tap delivers the payload, a reply is
 * recorded, and the message is then checked against the keyword rules — a
 * person who got one link can still ask for another.
 */
export async function processInboundMessage(
  message: InboundMessage,
  rules: DmAutomation[],
  token: TokenState,
): Promise<{ result: string; delivered: number; error?: string }> {
  if (message.from === token.igUserId) return { result: 'own message', delivered: 0 };
  // Outside the window nothing can be sent anyway, and an old message seen
  // for the first time — a rule just switched on, say — is not a request.
  if (Date.now() - message.at.getTime() > MESSAGING_WINDOW_MS) {
    return { result: 'outside 24h window', delivered: 0 };
  }

  const byId = new Map(rules.map((rule) => [rule.id, rule]));
  const tapRuleId = tappedRuleId(message.quickReplyPayload);
  const pending = await findPending(message, token, tapRuleId);

  if (pending) {
    const rule = pending.automationId ? byId.get(pending.automationId) : undefined;
    const buttonLabel = (rule?.openingButton?.trim() || DEFAULT_OPENING_BUTTON).toLowerCase();
    const isTap =
      rule !== undefined &&
      (tapRuleId === rule.id ||
        (pending.stage === 'opening' && message.text.trim().toLowerCase() === buttonLabel));

    if (isTap) {
      // Only one caller wins the tap, so the payload goes out once even if
      // the webhook and the poll both see it.
      const won = await db
        .update(dmSends)
        .set({ tappedAt: message.at, igsid: message.from })
        .where(and(eq(dmSends.id, pending.id), isNull(dmSends.tappedAt)))
        .returning({ id: dmSends.id });
      if (won.length === 0) return { result: 'tap already handled', delivered: 0 };

      const result = await deliverPayload(rule, message.from, token.igUserId, token.accessToken);
      if (!result.ok || result.gated) {
        // Release the tap: after a failure the poll can try again, and after
        // the follow prompt their next tap must still deliver.
        await db.update(dmSends).set({ tappedAt: null }).where(eq(dmSends.id, pending.id));
      }
      if (!result.ok) {
        return { result: 'tap delivery failed', delivered: 0, error: `deliver to ${message.from}: ${result.error}` };
      }
      if (result.gated) return { result: `follow prompt sent (rule ${rule.id})`, delivered: 0 };
      await db.update(dmSends).set({ stage: 'dm' }).where(eq(dmSends.id, pending.id));
      return { result: `tap delivered (rule ${rule.id})`, delivered: 1 };
    }

    if (!pending.repliedAt) {
      await db
        .update(dmSends)
        .set({ repliedAt: message.at, igsid: message.from })
        .where(and(eq(dmSends.id, pending.id), isNull(dmSends.repliedAt)));
    }
    // A button press for a rule that is off now: nothing else to do.
    if (tapRuleId !== null) return { result: 'reply recorded', delivered: 0 };
  }

  // This may be an inbound keyword trigger.
  const messageRules = rules.filter(
    (rule) => rule.triggerType !== 'comment' && rule.active && ruleAcceptsKind(rule, message.kind),
  );
  for (const rule of messageRules) {
    if (!matches(message.text, rule)) continue;

    const claimed = await db
      .insert(dmSends)
      .values({
        automationId: rule.id,
        commentId: message.id, // unique per inbound message
        commenterUsername: message.username ?? null,
        commentText: (message.text || `[${message.kind ?? 'message'}]`).slice(0, 500),
        igsid: message.from,
        status: rule.dryRun ? 'dry-run' : 'sent',
        stage: 'dm',
      })
      .onConflictDoNothing({ target: dmSends.commentId })
      .returning({ id: dmSends.id });
    if (claimed.length === 0) return { result: 'duplicate', delivered: 0 };
    if (rule.dryRun) return { result: `rule ${rule.id}: dry-run`, delivered: 0 };

    const result = await deliverPayload(rule, message.from, token.igUserId, token.accessToken, claimed[0].id);
    if (!result.ok) {
      await db
        .update(dmSends)
        .set({ status: result.capped ? 'skipped-cap' : 'failed', error: result.capped ? null : result.error })
        .where(eq(dmSends.id, claimed[0].id));
      if (result.capped) return { result: `rule ${rule.id}: skipped-cap`, delivered: 0 };
      return { result: `rule ${rule.id}: failed`, delivered: 0, error: `inbound ${message.from}: ${result.error}` };
    }
    return { result: `rule ${rule.id}: ${result.gated ? 'follow prompt sent' : 'sent'}`, delivered: result.gated ? 0 : 1 };
  }

  return { result: pending ? 'reply recorded' : 'no rule matched', delivered: 0 };
}

/** A message from the webhook, against every active rule. */
export async function handleMessageEvent(message: InboundMessage) {
  const token = await requireToken();
  const rules = await db.select().from(dmAutomations).where(eq(dmAutomations.active, true));
  return processInboundMessage(message, rules, token);
}

function kindOf(message: ConversationMessage): InboundKind {
  if (message.story?.mention) return 'story_mention';
  if (message.story?.reply_to) return 'story_reply';
  return 'dm';
}

/**
 * Reads the mailbox and moves each conversation one step forward. The
 * webhook does the same thing message by message; this catches what it
 * missed.
 */
export async function syncMailbox(rules: DmAutomation[]) {
  const token = await requireToken();
  const errors: string[] = [];
  let delivered = 0;

  const res = await fetchConversations(token.igUserId, token.accessToken);
  if (res.error) {
    return {
      delivered,
      followUps: 0,
      errors: [
        `Mailbox unreadable: ${res.error}. Taps and replies stay uncounted until ` +
          'instagram_business_manage_messages is on the token.',
      ],
    };
  }

  for (const conversation of res.data?.data ?? []) {
    const messages = [...(conversation.messages?.data ?? [])].sort(
      (a, b) => Date.parse(a.created_time ?? '') - Date.parse(b.created_time ?? ''),
    );

    for (const message of messages) {
      const from = message.from?.id;
      const kind = kindOf(message);
      // Our own messages carry the account's own id. A mention has no text.
      if (!from || from === token.igUserId) continue;
      if (!message.message && kind !== 'story_mention') continue;

      const outcome = await processInboundMessage(
        {
          id: message.id,
          from,
          username: message.from?.username ?? null,
          text: message.message ?? '',
          at: message.created_time ? new Date(message.created_time) : new Date(),
          kind,
        },
        rules,
        token,
      );
      delivered += outcome.delivered;
      if (outcome.error) errors.push(outcome.error);
    }
  }

  const followUps = await runFollowUps(rules, token.igUserId, token.accessToken, errors);
  return { delivered, followUps, errors };
}

/**
 * The actual payload, once the person is reachable.
 *
 * The follow gate runs here rather than at match time because
 * `is_user_follow_business` is only readable for someone already in the
 * mailbox. `gated` means the follow prompt went out instead of the link.
 *
 * `claimId` is set for a new claim (a keyword DM), whose own 'sent' row is
 * already in the count, so the cap is checked here; a tap was capped when
 * its comment was claimed.
 */
async function deliverPayload(
  rule: DmAutomation,
  igsid: string,
  igUserId: string,
  accessToken: string,
  claimId?: number,
): Promise<{ ok: true; gated?: boolean } | { ok: false; error: string; capped?: boolean }> {
  // The follow check and the counts are independent; read them together.
  const [profile, counts] = await Promise.all([
    rule.requireFollow ? fetchMessagingUser(igsid, accessToken) : Promise.resolve(null),
    sendCounts(rule.id),
  ]);
  if (claimId !== undefined && counts.today > rule.dailyCap) {
    return { ok: false, error: 'daily cap reached', capped: true };
  }

  if (profile?.data?.is_user_follow_business === false) {
    const nudge = await sendDirectMessage(
      igUserId,
      igsid,
      rule.followPrompt?.trim() || 'Please follow the account first, then tap the button again to get the link.',
      accessToken,
    );
    return nudge.ok ? { ok: true, gated: true } : { ok: false, error: nudge.error };
  }

  const sent = await sendPayloadMessage(rule, counts.total, igUserId, { id: igsid }, accessToken);
  return sent.ok ? { ok: true } : { ok: false, error: sent.error };
}

/**
 * One more message to the people who never answered.
 *
 * Instagram's 24-hour standard messaging window closes on silence, so a
 * follow-up set beyond 24 hours will be refused by Meta rather than by us —
 * the builder says so where the delay is chosen.
 */
async function runFollowUps(
  rules: DmAutomation[],
  igUserId: string,
  accessToken: string,
  errors: string[],
): Promise<number> {
  let count = 0;

  for (const rule of rules) {
    if (!rule.followUpEnabled || !rule.active || rule.dryRun) continue;
    const cutoff = new Date(Date.now() - rule.followUpHours * 60 * 60 * 1000);

    const due = await db
      .select()
      .from(dmSends)
      .where(
        and(
          eq(dmSends.automationId, rule.id),
          eq(dmSends.status, 'sent'),
          isNotNull(dmSends.igsid),
          // Meta only allows a further message once they have engaged: they
          // tapped, or they wrote first (a keyword DM, which has no post).
          // The IGSID alone no longer says that — a private reply records
          // it at send time.
          or(isNotNull(dmSends.tappedAt), isNull(dmSends.mediaId)),
          isNull(dmSends.repliedAt),
          isNull(dmSends.followedUpAt),
          // An ISO string: postgres-js cannot bind a Date inside raw SQL, which
          // made this query throw and follow-ups never send.
          raw`${dmSends.createdAt} < ${cutoff.toISOString()}::timestamptz`,
        ),
      )
      .limit(25);
    if (due.length === 0) continue;

    // Claim the batch before sending. Two overlapping polls each get a
    // disjoint set, so nobody is followed up twice. A failed follow-up stays
    // claimed and is attempted once rather than every run forever.
    const won = await db
      .update(dmSends)
      .set({ followedUpAt: new Date() })
      .where(and(inArray(dmSends.id, due.map((row) => row.id)), isNull(dmSends.followedUpAt)))
      .returning({ id: dmSends.id });
    const mine = new Set(won.map((row) => row.id));

    for (const row of due) {
      if (!row.igsid || !mine.has(row.id)) continue;
      const result = await sendDirectMessage(
        igUserId,
        row.igsid,
        rule.followUpText?.trim() || 'Did you get a chance to open the link? Reply here if you have any questions.',
        accessToken,
      );
      if (result.ok) count += 1;
      else errors.push(`follow-up ${row.id}: ${result.error}`);
    }
  }

  return count;
}
