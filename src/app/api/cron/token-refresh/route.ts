import { checkCronAuth, unauthorized } from '@/lib/auth';
import { refreshToken } from '@/lib/ig/token';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Long-lived tokens expire after 60 days and die silently. Called weekly by
 * .github/workflows/token-refresh.yml and daily by vercel.json; it is a no-op
 * until the last 10 days, so extra calls cost nothing.
 */
export async function POST(req: Request) {
  if (!checkCronAuth(req)) return unauthorized();

  const force = new URL(req.url).searchParams.get('force') === '1';

  try {
    const result = await refreshToken({ force });
    return Response.json({ ok: true, ...result });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // The failure is already recorded against the token row, which is what
    // drives the dashboard banner.
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function GET(req: Request) {
  return POST(req);
}
