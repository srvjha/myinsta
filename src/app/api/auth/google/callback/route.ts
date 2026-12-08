import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, mintSession, sessionCookieOptions } from '@/lib/auth';
import { isAuthDisabled } from '@/lib/env';
import {
  GOOGLE_CALLBACK_PATH,
  GOOGLE_FLOW_COOKIE,
  GOOGLE_FLOW_PATH,
  GoogleAuthError,
  completeGoogleSignIn,
} from '@/lib/google-auth';
import { decodeFlowState, safeNextPath, statesMatch } from '@/lib/oauth';
import { appUrl, flowCookieOptions } from '@/lib/oauth-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Google sends the browser back here. Verify state, exchange the code, check
 * the email against ALLOWED_EMAILS, then mint the ordinary session cookie —
 * the same one the APP_SECRET form sets, so nothing downstream can tell the
 * two apart.
 */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const flow = decodeFlowState(req.cookies.get(GOOGLE_FLOW_COOKIE)?.value);
  const next = safeNextPath(flow?.next);

  const finish = (res: NextResponse) => {
    // One attempt per cookie: a replayed callback finds no state to match.
    res.cookies.set(GOOGLE_FLOW_COOKIE, '', flowCookieOptions(GOOGLE_FLOW_PATH, 0));
    return res;
  };
  const fail = (error: string) => {
    const query = new URLSearchParams({ error });
    if (next !== '/') query.set('next', next);
    return finish(NextResponse.redirect(appUrl(req, `/login?${query}`)));
  };

  if (isAuthDisabled()) return finish(NextResponse.redirect(appUrl(req, '/')));

  const providerError = params.get('error');
  if (providerError) {
    return fail(providerError === 'access_denied' ? 'google_cancelled' : 'google_failed');
  }
  if (!flow?.verifier || !statesMatch(flow.state, params.get('state'))) {
    return fail('google_state');
  }
  const code = params.get('code');
  if (!code) return fail('google_failed');

  try {
    await completeGoogleSignIn({
      code,
      verifier: flow.verifier,
      redirectUri: appUrl(req, GOOGLE_CALLBACK_PATH).toString(),
    });
  } catch (err) {
    const reason = err instanceof GoogleAuthError ? err.code : 'failed';
    console.warn('[auth] Google sign-in refused:', err instanceof Error ? err.message : err);
    return fail(`google_${reason}`);
  }

  const session = mintSession();
  const res = NextResponse.redirect(appUrl(req, next));
  res.cookies.set(SESSION_COOKIE, session.value, sessionCookieOptions(session.maxAge));
  return finish(res);
}
