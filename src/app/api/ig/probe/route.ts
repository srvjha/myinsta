import { and, desc, eq, like, not } from 'drizzle-orm';
import { db } from '@/lib/db';
import { media } from '@/lib/db/schema';
import { isAuthenticated, unauthorized } from '@/lib/auth';
import { ProbeTargetError, probeScope, type Scope } from '@/lib/ig/capabilities';
import { requireToken } from '@/lib/ig/token';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Probes each metric individually and persists which ones this account
 * actually returns. Run once at setup, and again whenever Meta deprecates
 * something — which they do often.
 */
export async function POST() {
  if (!(await isAuthenticated())) return unauthorized();

  try {
    const token = await requireToken();
    const results: Record<string, unknown> = {};

    results.account = await probeScope('account', token.accessToken, token.igUserId);

    const scopes: [Scope, string][] = [
      ['media:REELS', 'REELS'],
      ['media:FEED', 'FEED'],
      ['media:STORY', 'STORY'],
    ];

    for (const [scope, productType] of scopes) {
      // Seeded rows do not exist on Instagram; probing one 404s every metric.
      const [sample] = await db
        .select({ id: media.id })
        .from(media)
        .where(and(eq(media.mediaProductType, productType), not(like(media.id, 'seed-%'))))
        .orderBy(desc(media.publishedAt))
        .limit(1);

      if (!sample) {
        results[scope] = {
          skipped: `No real ${productType} post stored yet. Run an ingest first.`,
        };
        continue;
      }

      try {
        results[scope] = await probeScope(scope, token.accessToken, sample.id);
      } catch (e) {
        if (e instanceof ProbeTargetError) results[scope] = { skipped: e.message };
        else throw e;
      }
    }

    return Response.json({ ok: true, results });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
