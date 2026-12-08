import { NextResponse, type NextRequest } from 'next/server';
import { getGoogleAuthConfig, isAuthDisabled } from '@/lib/env';
import {
  GOOGLE_CALLBACK_PATH,
  GOOGLE_FLOW_COOKIE,
  GOOGLE_FLOW_PATH,
  buildGoogleAuthorizeUrl,
} from '@/lib/google-auth';
import { encodeFlowState, parseAllowedEmails, randomToken, safeNextPath } from '@/lib/oauth';
import { appUrl, flowCookieOptions } from '@/lib/oauth-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Starts "Sign in with Google". Public (listed in middleware): it is how a
 * signed-out owner gets in. State and the PKCE verifier wait in a short-lived
 * httpOnly cookie scoped to this path until the callback.
 */
export async function GET(req: NextRequest) {
  const next = safeNextPath(req.nextUrl.searchParams.get('next'));
  const back = (error: string) => {
    const query = new URLSearchParams({ error });
    if (next !== '/') query.set('next', next);
    return NextResponse.redirect(appUrl(req, `/login?${query}`));
  };

  if (isAuthDisabled()) return NextResponse.redirect(appUrl(req, '/'));

  const config = getGoogleAuthConfig();
  if (!config) return back('google_disabled');
  // Fail closed before sending anyone to Google: nobody could be let in.
  if (parseAllowedEmails(config.allowedEmailsRaw).size === 0) return back('google_no_allowlist');

  const state = randomToken();
  const verifier = randomToken();
  const authorize = buildGoogleAuthorizeUrl({
    clientId: config.clientId,
    redirectUri: appUrl(req, GOOGLE_CALLBACK_PATH).toString(),
    state,
    verifier,
  });

  const res = NextResponse.redirect(authorize);
  res.cookies.set(
    GOOGLE_FLOW_COOKIE,
    encodeFlowState({ state, verifier, next }),
    flowCookieOptions(GOOGLE_FLOW_PATH),
  );
  return res;
}
