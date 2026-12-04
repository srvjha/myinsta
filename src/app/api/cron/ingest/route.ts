import { checkCronAuth, unauthorized } from '@/lib/auth';
import { runIngest } from '@/lib/ig/ingest';

export const runtime = 'nodejs';
// A full ingest is one call per post plus account metrics; 60s was tight.
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/** Called hourly by .github/workflows/ingest.yml with a bearer secret. */
export async function POST(req: Request) {
  if (!checkCronAuth(req)) return unauthorized();

  const url = new URL(req.url);
  const force = url.searchParams.get('force') === '1';

  try {
    const result = await runIngest({ trigger: 'github-actions', force });
    // Errors inside the run are reported but do not fail the request — a
    // single dead metric must never abort the whole ingest.
    return Response.json(result, { status: result.ok ? 200 : 207 });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function GET(req: Request) {
  return POST(req);
}
