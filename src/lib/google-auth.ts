import 'server-only';
import { getGoogleAuthConfig } from '@/lib/env';
import { isEmailAllowed, isVerifiedFlag, parseAllowedEmails, pkceChallenge } from '@/lib/oauth';

/**
 * "Sign in with Google" as a plain OAuth 2.0 authorization-code flow with
 * PKCE. Google only answers "who is this"; the allow-list decides, and a
 * successful sign-in mints the same session cookie the APP_SECRET form does.
 */

export const GOOGLE_FLOW_COOKIE = 'myinsta_google_oauth';
export const GOOGLE_FLOW_PATH = '/api/auth/google';
export const GOOGLE_CALLBACK_PATH = '/api/auth/google/callback';

const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';

/** What the login page needs to know to render the Google option. */
export function getGoogleLoginStatus(): { enabled: false } | { enabled: true; hasAllowList: boolean } {
  const config = getGoogleAuthConfig();
  if (!config) return { enabled: false };
  return { enabled: true, hasAllowList: parseAllowedEmails(config.allowedEmailsRaw).size > 0 };
}

export function buildGoogleAuthorizeUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  verifier: string;
}): URL {
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set('client_id', input.clientId);
  url.searchParams.set('redirect_uri', input.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email');
  url.searchParams.set('state', input.state);
  url.searchParams.set('code_challenge', pkceChallenge(input.verifier));
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('prompt', 'select_account');
  return url;
}

export class GoogleAuthError extends Error {
  constructor(
    message: string,
    readonly code: 'failed' | 'unverified' | 'denied',
  ) {
    super(message);
  }
}

/**
 * Exchanges the code, reads the profile and applies the allow-list. Returns
 * the allowed email or throws a GoogleAuthError. Never returns or logs the
 * tokens themselves.
 */
export async function completeGoogleSignIn(input: {
  code: string;
  verifier: string;
  redirectUri: string;
}): Promise<string> {
  const config = getGoogleAuthConfig();
  if (!config) throw new GoogleAuthError('Google sign-in is not configured', 'failed');

  const tokenRes = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: input.code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: input.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: input.verifier,
    }),
    cache: 'no-store',
  });
  const tokenBody = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!tokenRes.ok || !tokenBody.access_token) {
    throw new GoogleAuthError(
      `Google token exchange failed (${tokenRes.status}${tokenBody.error ? `: ${tokenBody.error}` : ''})`,
      'failed',
    );
  }

  const infoRes = await fetch(USERINFO_URL, {
    headers: { authorization: `Bearer ${tokenBody.access_token}` },
    cache: 'no-store',
  });
  const info = (await infoRes.json().catch(() => ({}))) as {
    email?: string;
    email_verified?: unknown;
  };
  if (!infoRes.ok || !info.email) {
    throw new GoogleAuthError(`Google userinfo failed (${infoRes.status})`, 'failed');
  }
  if (!isVerifiedFlag(info.email_verified)) {
    throw new GoogleAuthError('Google account email is not verified', 'unverified');
  }
  if (!isEmailAllowed(info.email, parseAllowedEmails(config.allowedEmailsRaw))) {
    throw new GoogleAuthError('Google account is not on ALLOWED_EMAILS', 'denied');
  }
  return info.email.trim().toLowerCase();
}
