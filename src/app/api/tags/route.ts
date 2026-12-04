import { z } from 'zod';
import { db } from '@/lib/db';
import { experimentTags } from '@/lib/db/schema';
import { isAuthenticated, unauthorized } from '@/lib/auth';
import {
  AUDIENCE_TARGETS,
  PILLARS,
  CTA_TYPES,
  FIRST_FRAME_STYLES,
  FORMATS,
  FRAMINGS,
  HOOK_TYPES,
  LANGUAGE_MIXES,
  TOPIC_CLUSTERS,
} from '@/lib/metrics/enums';

export const runtime = 'nodejs';

/** Empty strings from a <select> mean "not chosen", not "invalid". */
const optionalEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .union([z.enum(values), z.literal('')])
    .optional()
    .transform((v) => (v === '' || v === undefined ? null : v));

const optionalText = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v.trim() === '' ? null : v.trim()));

const bodySchema = z.object({
  mediaId: z.string().min(1),
  topicCluster: optionalEnum(TOPIC_CLUSTERS),
  pillar: optionalEnum(PILLARS),
  topic: optionalText,
  hookType: optionalEnum(HOOK_TYPES),
  framing: optionalEnum(FRAMINGS),
  format: optionalEnum(FORMATS),
  seriesName: optionalText,
  seriesPart: z
    .union([z.number(), z.string()])
    .optional()
    .transform((v) => {
      if (v === undefined || v === '') return null;
      const n = Number(v);
      return Number.isInteger(n) && n > 0 ? n : null;
    }),
  ctaType: optionalEnum(CTA_TYPES),
  languageMix: optionalEnum(LANGUAGE_MIXES),
  hasOnScreenText: z.boolean().optional().default(false),
  firstFrameStyle: optionalEnum(FIRST_FRAME_STYLES),
  audienceTarget: optionalEnum(AUDIENCE_TARGETS),
  hypothesis: optionalText,
  variableChanged: optionalText,
  notes: optionalText,
});

export async function POST(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid tag payload.', issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { mediaId, ...values } = parsed.data;

  // variable_changed is what makes a post analysable, so it also marks the
  // post as analysed rather than requiring a second action.
  const analysedAt = values.variableChanged ? new Date() : null;

  await db
    .insert(experimentTags)
    .values({ mediaId, ...values, analysedAt, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: experimentTags.mediaId,
      set: { ...values, analysedAt, updatedAt: new Date() },
    });

  return Response.json({ ok: true, mediaId });
}
