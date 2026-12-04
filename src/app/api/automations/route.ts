import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { dmAutomations } from '@/lib/db/schema';
import { isAuthenticated, unauthorized } from '@/lib/auth';
import { runAutomations } from '@/lib/automations/runner';
import { MATCH_TYPES, TARGET_MODES, TRIGGER_TYPES } from '@/lib/automations/kinds';

export const runtime = 'nodejs';
export const maxDuration = 120;

/** A link field that tolerates an empty string from an untouched input. */
const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .nullish()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^https?:\/\//i.test(v), 'A link must start with http:// or https://');

const draftSchema = z.object({
  name: z.string().trim().min(1).max(80),
  triggerType: z.enum(TRIGGER_TYPES).default('comment'),
  targetMode: z.enum(TARGET_MODES).default('all'),
  mediaIds: z.array(z.string()).max(30).default([]),
  keywords: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  matchType: z.enum(MATCH_TYPES).default('contains'),
  openingEnabled: z.boolean().default(true),
  openingText: z.string().trim().max(900).default(''),
  openingButton: z.string().trim().max(20).default('Send me the link'),
  dmText: z.string().trim().min(1).max(900),
  dmVariants: z.array(z.string().trim().max(900)).max(5).default([]),
  link: optionalUrl,
  requireFollow: z.boolean().default(false),
  followPrompt: z.string().trim().max(900).default(''),
  publicReply: z.string().trim().max(200).default(''),
  followUpEnabled: z.boolean().default(false),
  followUpText: z.string().trim().max(900).default(''),
  followUpHours: z.number().int().min(1).max(168).default(24),
  dailyCap: z.number().int().min(1).max(500).default(50),
});

/** Optional status, so the builder can save a rule and its state in one request. */
const statusFields = {
  active: z.boolean().optional(),
  dryRun: z.boolean().optional(),
};

/** `specific` with nothing picked would silently answer no post at all. */
function targetProblem(draft: z.infer<typeof draftSchema>): string | null {
  return draft.targetMode === 'specific' && draft.mediaIds.filter(Boolean).length === 0
    ? 'Pick at least one post, or choose a different target.'
    : null;
}

/**
 * A keyword rule with no keyword would answer every comment on the account,
 * which is never what someone meant to build. `any` is how you ask for that
 * on purpose.
 */
function keywordProblem(draft: z.infer<typeof draftSchema>): string | null {
  if (draft.matchType === 'any') return null;
  return draft.keywords.filter((k) => k.trim()).length === 0
    ? 'Add at least one keyword, or set the match to “any comment at all”.'
    : null;
}

/** The draft, flattened onto the columns. */
function toRow(draft: z.infer<typeof draftSchema>) {
  const keywords = draft.keywords.map((k) => k.trim()).filter(Boolean);
  const mediaIds = draft.targetMode === 'specific' ? draft.mediaIds : [];

  return {
    name: draft.name,
    triggerType: draft.triggerType,
    targetMode: draft.targetMode,
    // The legacy single-value columns stay in step with the arrays so old
    // readers and new ones agree.
    keyword: keywords[0] ?? '',
    keywords,
    mediaId: mediaIds[0] ?? null,
    mediaIds,
    matchType: draft.matchType,
    openingEnabled: draft.openingEnabled,
    openingText: draft.openingText || null,
    openingButton: draft.openingButton || 'Send me the link',
    dmText: draft.dmText,
    dmVariants: draft.dmVariants.map((v) => v.trim()).filter(Boolean),
    link: draft.link,
    requireFollow: draft.requireFollow,
    followPrompt: draft.followPrompt || null,
    publicReply: draft.publicReply || null,
    followUpEnabled: draft.followUpEnabled,
    followUpText: draft.followUpText || null,
    followUpHours: draft.followUpHours,
    dailyCap: draft.dailyCap,
  };
}

function badRequest(error: string, issues?: unknown) {
  return Response.json({ error, issues }, { status: 400 });
}

export async function POST(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();

  const parsed = draftSchema.extend(statusFields).safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest(parsed.error.issues[0]?.message ?? 'Invalid automation.', parsed.error.issues);
  }
  const problem = targetProblem(parsed.data) ?? keywordProblem(parsed.data);
  if (problem) return badRequest(problem);

  // Unless the builder says otherwise, new rules start inactive and in dry
  // run: saving must never by default be what starts messaging real people.
  const { active = false, dryRun = true } = parsed.data;
  const [row] = await db
    .insert(dmAutomations)
    .values({ ...toRow(parsed.data), active, dryRun })
    .returning();

  return Response.json({ ok: true, automation: row });
}

/** Full replace from the builder, or a one-field toggle from the list. */
const fullPatchSchema = draftSchema.extend({ id: z.number().int(), ...statusFields });
const togglePatchSchema = z.object({ id: z.number().int(), ...statusFields });

export async function PATCH(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();

  const json: unknown = await req.json().catch(() => null);
  // Pick the shape up front: as a union, an invalid full draft would fall
  // through to the toggle branch and "succeed" having saved nothing.
  const isFull = typeof json === 'object' && json !== null && 'dmText' in json;

  let id: number;
  let values: Record<string, unknown>;

  if (isFull) {
    const parsed = fullPatchSchema.safeParse(json);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? 'Invalid update.', parsed.error.issues);
    }
    const draft = parsed.data;
    const problem = targetProblem(draft) ?? keywordProblem(draft);
    if (problem) return badRequest(problem);

    id = draft.id;
    const [existing] = await db
      .select({ targetMode: dmAutomations.targetMode })
      .from(dmAutomations)
      .where(eq(dmAutomations.id, id));
    if (!existing) return Response.json({ error: 'Automation not found.' }, { status: 404 });

    const { mediaId, mediaIds, ...rest } = toRow(draft);
    values = { ...rest, active: draft.active, dryRun: draft.dryRun };
    if (draft.targetMode !== 'next') {
      values = { ...values, mediaId, mediaIds };
    } else if (existing.targetMode !== 'next') {
      // The runner binds the newest post published since createdAt, so
      // switching to 'next' restarts that clock and clears any binding.
      values = { ...values, mediaId: null, mediaIds: [], createdAt: new Date() };
    }
    // Already 'next': keep whatever post the runner has bound.
  } else {
    const parsed = togglePatchSchema.safeParse(json);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? 'Invalid update.', parsed.error.issues);
    }
    id = parsed.data.id;
    values = { active: parsed.data.active, dryRun: parsed.data.dryRun };
  }

  const [row] = await db
    .update(dmAutomations)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(dmAutomations.id, id))
    .returning();

  return Response.json({ ok: true, automation: row });
}

export async function DELETE(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();

  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!Number.isInteger(id)) return badRequest('An id is required.');

  await db.delete(dmAutomations).where(eq(dmAutomations.id, id));
  return Response.json({ ok: true });
}

/** Manual run. `dryRun=1` matches and logs without sending anything. */
export async function PUT(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();

  const url = new URL(req.url);
  const id = Number(url.searchParams.get('id'));

  try {
    const summary = await runAutomations({
      automationId: Number.isInteger(id) ? id : undefined,
      forceDryRun: url.searchParams.get('dryRun') === '1',
    });
    return Response.json({ ok: true, ...summary });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
