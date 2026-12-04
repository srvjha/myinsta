import { z } from 'zod';
import { db } from '@/lib/db';
import { retentionManual } from '@/lib/db/schema';
import { isAuthenticated, unauthorized } from '@/lib/auth';

export const runtime = 'nodejs';

const pct = z
  .union([z.number(), z.string()])
  .optional()
  .transform((v) => {
    if (v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && n <= 100 ? String(n) : null;
  });

const bodySchema = z.object({
  mediaId: z.string().min(1),
  pctAt3s: pct,
  pctAt25: pct,
  pctAt50: pct,
  pctAt75: pct,
  pctAt100: pct,
  dropOffNote: z
    .string()
    .optional()
    .transform((v) => (v === undefined || v.trim() === '' ? null : v.trim())),
});

export async function POST(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { error: 'Retention values must be percentages between 0 and 100.', issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { mediaId, ...values } = parsed.data;

  await db
    .insert(retentionManual)
    .values({ mediaId, ...values, enteredAt: new Date() })
    .onConflictDoUpdate({
      target: retentionManual.mediaId,
      set: { ...values, enteredAt: new Date() },
    });

  return Response.json({ ok: true });
}
