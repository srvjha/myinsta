import 'server-only';
import { getEnv } from '@/lib/env';
import { getSetting, setSetting } from '@/lib/settings';
import { IgError } from './client';
import { exchangeForLongLived, storeToken } from './token';

/**
 * Connecting an Instagram account: the in-app "Connect Instagram" flow
 * (Instagram API with Instagram Login / Business Login) and the
 * `pnpm ig:token` script both end in `installToken`, so a token is always
 * stored, cached and labelled the same way.
 */

export const IG_OAUTH_COOKIE = 'myinsta_ig_oauth';
export const IG_OAUTH_PATH = '/api/ig/oauth';
export const IG_CALLBACK_PATH = '/api/ig/oauth/callback';

export const IG_SCOPES = [
  'instagram_business_basic',
  'instagram_business_manage_messages',
  'instagram_business_manage_comments',
  'instagram_business_content_publish',
  'instagram_business_manage_insights',
] as const;

/** 60 days: the documented lifetime of a long-lived Instagram token. */
export const LONG_LIVED_SECONDS = 60 * 86_400;

const CONNECTION_KEY = 'ig_connection';

export type IgConnection = { igUserId: string; username: string | null; connectedAt: string };

/** The account the stored token belongs to, as recorded when it was installed. */
export async function getConnection(): Promise<IgConnection | null> {
  return getSetting<IgConnection | null>(CONNECTION_KEY, null);
}

export function buildInstagramAuthorizeUrl(input: {
  appId: string;
  redirectUri: string;
  state: string;
}): URL {
  const url = new URL('https://www.instagram.com/oauth/authorize');
  url.searchParams.set('client_id', input.appId);
  url.searchParams.set('redirect_uri', input.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', IG_SCOPES.join(','));
  url.searchParams.set('state', input.state);
  return url;
}

/**
 * Trades the authorization code for a short-lived (1 hour) token. Business
 * Login has answered both flat and wrapped in `data: [...]`, so accept both.
 */
export async function exchangeCodeForShortLived(code: string, redirectUri: string) {
  const env = getEnv();
  if (!env.IG_APP_ID || !env.IG_APP_SECRET) {
    throw new Error('IG_APP_ID and IG_APP_SECRET are required to connect Instagram.');
  }

  const res = await fetch('https://api.instagram.com/oauth/access_token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.IG_APP_ID,
      client_secret: env.IG_APP_SECRET,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
      code,
    }),
    cache: 'no-store',
  });

  type Entry = { access_token?: string; user_id?: string | number; permissions?: string[] | string };
  const body = (await res.json().catch(() => ({}))) as Entry & {
    data?: Entry[];
    error_message?: string;
    error?: { message?: string };
  };
  const entry = body.data?.[0] ?? body;
  if (!res.ok || !entry.access_token) {
    const message = body.error_message ?? body.error?.message ?? `Code exchange failed (${res.status})`;
    throw new IgError(message, res.status);
  }

  const granted =
    typeof entry.permissions === 'string'
      ? entry.permissions.split(',').map((p) => p.trim())
      : (entry.permissions ?? null);
  return { accessToken: entry.access_token, permissions: granted };
}

/**
 * Resolves the account behind a long-lived token, stores the token (which
 * drops the in-memory token cache) and records who it belongs to.
 */
export async function installToken(input: {
  accessToken: string;
  expiresInSeconds?: number | null;
}): Promise<{ igUserId: string; username: string | null }> {
  const env = getEnv();

  // Resolve the Instagram-scoped user id from the token itself, so IG_USER_ID
  // never has to be looked up by hand.
  const meUrl = new URL(`https://graph.instagram.com/${env.IG_API_VERSION}/me`);
  meUrl.searchParams.set('fields', 'id,username');
  meUrl.searchParams.set('access_token', input.accessToken);

  const res = await fetch(meUrl, { cache: 'no-store' });
  const body = (await res.json().catch(() => ({}))) as {
    id?: string;
    username?: string;
    error?: { message?: string };
  };
  if (!res.ok || !body.id) {
    throw new IgError(
      `Could not read the account from this token: ${body.error?.message ?? res.status}`,
      res.status,
    );
  }

  await storeToken({
    accessToken: input.accessToken,
    igUserId: body.id,
    expiresInSeconds: input.expiresInSeconds ?? undefined,
  });
  const connection: IgConnection = {
    igUserId: body.id,
    username: body.username ?? null,
    connectedAt: new Date().toISOString(),
  };
  await setSetting(CONNECTION_KEY, connection);

  return { igUserId: body.id, username: connection.username };
}

/** The whole OAuth callback: code -> short-lived -> long-lived -> stored. */
export async function connectWithCode(input: { code: string; redirectUri: string }) {
  const short = await exchangeCodeForShortLived(input.code, input.redirectUri);
  const long = await exchangeForLongLived(short.accessToken);
  const account = await installToken({
    accessToken: long.accessToken,
    expiresInSeconds: long.expiresIn ?? LONG_LIVED_SECONDS,
  });
  const missingScopes = short.permissions
    ? IG_SCOPES.filter((scope) => !short.permissions!.includes(scope))
    : [];
  return { ...account, missingScopes };
}
