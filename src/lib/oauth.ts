import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Pure helpers shared by the two OAuth flows (Google sign-in and Instagram
 * connect). No env, no database, no Next imports, so they can be unit-tested
 * with plain `node --test`.
 */

/** URL-safe random string. 32 bytes -> 43 characters, enough for state and PKCE. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** RFC 7636 S256 code challenge for a PKCE verifier. */
export function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

/**
 * Same-site paths only. `//host` and `/\host` are protocol-relative to
 * browsers, so anything not starting with a single `/` falls back to `/`.
 * Shared with the APP_SECRET login form so both flows redirect identically.
 */
export function safeNextPath(next: string | null | undefined): string {
  if (typeof next !== 'string' || next === '') return '/';
  return /^\/(?![/\\])/.test(next) ? next : '/';
}

/** ALLOWED_EMAILS: comma-separated, trimmed, case-insensitive. */
export function parseAllowedEmails(raw: string | null | undefined): Set<string> {
  return new Set(
    (raw ?? '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

/** An empty allow-list admits nobody: fail closed. */
export function isEmailAllowed(email: string | null | undefined, allowed: Set<string>): boolean {
  if (!email || allowed.size === 0) return false;
  return allowed.has(email.trim().toLowerCase());
}

/** Constant-time comparison of the `state` echoed back against the cookie copy. */
export function statesMatch(expected: string | null | undefined, actual: string | null | undefined) {
  if (!expected || !actual) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(actual);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * The short-lived flow state kept in an httpOnly cookie between the redirect
 * out and the callback. JSON, base64url-encoded so it is a safe cookie value.
 */
export type FlowState = { state: string; verifier?: string; next?: string };

export function encodeFlowState(value: FlowState): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function decodeFlowState(raw: string | null | undefined): FlowState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    const { state, verifier, next } = parsed as Record<string, unknown>;
    if (typeof state !== 'string' || !state) return null;
    return {
      state,
      ...(typeof verifier === 'string' ? { verifier } : {}),
      ...(typeof next === 'string' ? { next } : {}),
    };
  } catch {
    return null;
  }
}

/** Instagram appends `#_` to the authorization code; it is not part of it. */
export function stripInstagramCode(code: string): string {
  return code.replace(/#_$/, '');
}

/** Google's userinfo has returned email_verified as both a boolean and a string. */
export function isVerifiedFlag(value: unknown): boolean {
  return value === true || value === 'true';
}
