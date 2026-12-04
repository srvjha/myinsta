import { z } from 'zod';
import { isAuthenticated, unauthorized } from '@/lib/auth';
import { generateCaptions } from '@/lib/ai/generators';
import { AiUnavailableError } from '@/lib/ai/provider';
import { GenerationError } from '@/lib/ai/validated';
import { CAPTION_LANGUAGES, CAPTION_LENGTHS } from '@/lib/ai/schemas';
import { computeHashtags } from '@/lib/metrics/analytics';
import { getPostRows } from '@/lib/queries';

export const runtime = 'nodejs';
export const maxDuration = 120;

const bodySchema = z.object({
  topic: z.string().min(1),
  transcript: z.string().nullish(),
  angle: z.string().max(200).nullish(),
  language: z.enum(CAPTION_LANGUAGES).default('english'),
  length: z.enum(CAPTION_LENGTHS).default('short'),
});

export async function POST(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'A topic is required.' }, { status: 400 });

  try {
    // Hashtag tiers come from this account's measured history, which beats
    // any generic popularity list for a niche this narrow.
    const posts = await getPostRows(300).catch(() => []);
    const provenHashtags = computeHashtags(posts, 2).slice(0, 12);

    const result = await generateCaptions({ ...parsed.data, provenHashtags });
    return Response.json({ ok: true, ...result });
  } catch (e) {
    if (e instanceof AiUnavailableError) return Response.json({ error: e.message }, { status: 503 });
    // A zod dump on screen is not an error message. Show the readable one.
    if (e instanceof GenerationError) {
      return Response.json({ error: e.humanMessage }, { status: 502 });
    }
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
