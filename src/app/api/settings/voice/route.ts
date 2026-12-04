import { z } from 'zod';
import { isAuthenticated, unauthorized } from '@/lib/auth';
import { saveVoiceProfile } from '@/lib/ai/voice';

export const runtime = 'nodejs';

const bodySchema = z.object({
  examples: z.array(z.object({ title: z.string(), script: z.string() })).max(12),
  toneRules: z.array(z.string()),
  bannedPhrases: z.array(z.string()),
  signaturePatterns: z.array(z.string()),
});

export async function POST(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid voice profile.', issues: parsed.error.issues },
      { status: 400 },
    );
  }

  await saveVoiceProfile(parsed.data);
  return Response.json({ ok: true });
}
