/**
 * Edge-safe constants only. Middleware runs on the Edge runtime and cannot
 * import `node:crypto`, so the cookie name lives here rather than in
 * `auth.ts` — importing the name from there drags the whole HMAC module,
 * and its Node built-ins, into the Edge bundle.
 */
export const SESSION_COOKIE = 'myinsta_session';

export const SESSION_DAYS = 30;

/**
 * Cheap, signature-free check: is the cookie present and unexpired? Enough
 * for middleware to route on. The HMAC is verified on the Node runtime by
 * `verifySession`, and every page and route re-checks it there.
 */
export function looksUnexpired(token: string | undefined): boolean {
  if (!token) return false;
  const expires = Number(token.split('.')[0]);
  return Number.isFinite(expires) && expires > Date.now();
}
