import { sql as raw } from 'drizzle-orm';
import { db } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Liveness for the host's health check and uptime monitors: the process is
 * up and the database answers. Public, and reveals nothing beyond that.
 */
export async function GET() {
  try {
    await db.execute(raw`select 1`);
    return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
