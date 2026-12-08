import { NextResponse, type NextRequest } from 'next/server';
import { isAuthenticated } from '@/lib/auth';
import { getEnv } from '@/lib/env';
import {
  IG_CALLBACK_PATH,
  IG_OAUTH_COOKIE,
  IG_OAUTH_PATH,
  buildInstagramAuthorizeUrl,
} from '@/lib/ig/connect';
import { encodeFlowState, randomToken } from '@/lib/oauth';
import { appUrl, flowCookieOptions } from '@/lib/oauth-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * "Connect Instagram" on Settings: send the signed-in owner to Instagram's
 * Business Login with a fresh state, kept in an httpOnly cookie until the
 * callback.
 */
export async function GET(req: NextRequest) {
  if (!(await isAuthenticated())) {
    return NextResponse.redirect(appUrl(req, '/login?next=%2Fsettings'));
  }

  const env = getEnv();
  if (!env.IG_APP_ID || !env.IG_APP_SECRET) {
    return NextResponse.redirect(appUrl(req, '/settings?ig=error&reason=not_configured'));
  }

  const state = randomToken();
  const authorize = buildInstagramAuthorizeUrl({
    appId: env.IG_APP_ID,
    redirectUri: appUrl(req, IG_CALLBACK_PATH).toString(),
    state,
  });

  const res = NextResponse.redirect(authorize);
  res.cookies.set(IG_OAUTH_COOKIE, encodeFlowState({ state }), flowCookieOptions(IG_OAUTH_PATH));
  return res;
}
