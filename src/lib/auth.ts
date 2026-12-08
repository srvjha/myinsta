import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { getEnv, isAuthDisabled, resolveAppSecret } from '@/lib/env';
import { SESSION_COOKIE, SESSION_DAYS } from '@/lib/session';

export { SESSION_COOKIE } from '@/lib/session';

/**
 * Single user, shared secret. Not a user system, deliberately.
 * The cookie holds an HMAC of an expiry stamp so it cannot be forged or
 * replayed past its window, and never contains APP_SECRET itself.
 */
function sign(payload: string) {
  return createHmac('sha256', resolveAppSecret(getEnv())).update(payload).digest('hex');
}

export function mintSession(): { value: string; maxAge: number } {
  const expires = Date.now() + SESSION_DAYS * 86_400_000;
  const payload = String(expires);
  return { value: `${payload}.${sign(payload)}`, maxAge: SESSION_DAYS * 86_400 };
}

/**
 * Cookie attributes for the session, shared by every way of signing in so a
 * Google sign-in and an APP_SECRET sign-in produce the identical cookie.
 */
export function sessionCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  };
}

export function verifySession(token: string | undefined): boolean {
  if (!token) return false;
  const [payload, mac] = token.split('.');
  if (!payload || !mac) return false;
  const expected = sign(payload);
  if (mac.length !== expected.length) return false;
  if (!timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return false;
  const expires = Number(payload);
  return Number.isFinite(expires) && expires > Date.now();
}

export function checkSecret(input: string): boolean {
  const secret = resolveAppSecret(getEnv());
  const a = Buffer.from(input);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function isAuthenticated(): Promise<boolean> {
  if (isAuthDisabled()) return true;
  const jar = await cookies();
  return verifySession(jar.get(SESSION_COOKIE)?.value);
}

/** Guard for cron routes called by GitHub Actions with a bearer token. */
export function checkCronAuth(req: Request): boolean {
  const header = req.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return false;
  const secret = getEnv().CRON_SECRET;
  const a = Buffer.from(token);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function unauthorized(message = 'Unauthorized') {
  return Response.json({ error: message }, { status: 401 });
}
