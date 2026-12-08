import { NextResponse, type NextRequest } from 'next/server';
import { subscribeAccount } from '@/lib/automations/webhook';
import { isAuthenticated } from '@/lib/auth';
import { IG_CALLBACK_PATH, IG_OAUTH_COOKIE, IG_OAUTH_PATH, connectWithCode } from '@/lib/ig/connect';
import { decodeFlowState, statesMatch, stripInstagramCode } from '@/lib/oauth';
import { appUrl, flowCookieOptions } from '@/lib/oauth-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Instagram sends the browser back here after Business Login. The session
 * and state cookies are sameSite=lax, so they survive this top-level
 * redirect. Code -> short-lived token -> 60-day token -> stored through the
 * same path as `pnpm ig:token`, then the account is subscribed to webhooks.
 *
 * The token is never logged, rendered or put in a URL; only outcome codes
 * travel back to Settings.
 */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;

  const back = (query: Record<string, string>) => {
    const res = NextResponse.redirect(appUrl(req, `/settings?${new URLSearchParams(query)}`));
    // One attempt per cookie: a replayed callback finds no state to match.
    res.cookies.set(IG_OAUTH_COOKIE, '', flowCookieOptions(IG_OAUTH_PATH, 0));
    return res;
  };

  if (!(await isAuthenticated())) {
    return NextResponse.redirect(appUrl(req, '/login?next=%2Fsettings'));
  }

  if (params.get('error') || params.get('error_reason')) {
    const cancelled =
      params.get('error_reason') === 'user_denied' || params.get('error') === 'access_denied';
    return back({ ig: 'error', reason: cancelled ? 'cancelled' : 'denied' });
  }

  const flow = decodeFlowState(req.cookies.get(IG_OAUTH_COOKIE)?.value);
  if (!statesMatch(flow?.state, params.get('state'))) {
    return back({ ig: 'error', reason: 'state' });
  }

  const rawCode = params.get('code');
  if (!rawCode) return back({ ig: 'error', reason: 'failed' });

  let missingScopes: readonly string[] = [];
  try {
    const result = await connectWithCode({
      code: stripInstagramCode(rawCode),
      redirectUri: appUrl(req, IG_CALLBACK_PATH).toString(),
    });
    missingScopes = result.missingScopes;
  } catch (err) {
    console.error('[ig-connect] failed:', err instanceof Error ? err.message : err);
    return back({ ig: 'error', reason: 'failed' });
  }

  const query: Record<string, string> = { ig: 'connected' };
  if (missingScopes.length > 0) query.scopes = 'partial';

  // The token is stored either way; a failed subscription only means
  // automations fall back to the poll until "Subscribe account" succeeds.
  try {
    const subscription = await subscribeAccount();
    if (!subscription.ok) {
      console.warn('[ig-connect] webhook subscription failed:', subscription.error);
      query.webhooks = 'failed';
    }
  } catch (err) {
    console.warn('[ig-connect] webhook subscription failed:', err instanceof Error ? err.message : err);
    query.webhooks = 'failed';
  }

  return back(query);
}
