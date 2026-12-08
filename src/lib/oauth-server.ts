import 'server-only';
import { getAppOrigin } from '@/lib/env';

/**
 * Where this app lives, for redirect URIs and redirects back into the app.
 * APP_URL wins so the redirect URI matches exactly what is registered with
 * Google and Meta; without it (local development) the request's own origin
 * is used.
 */
export function appUrl(req: Request, path: string): URL {
  return new URL(path, getAppOrigin() ?? new URL(req.url).origin);
}

/**
 * The cookie that carries state (and the PKCE verifier) across the trip to
 * the provider and back. sameSite=lax is what lets it ride along on the
 * provider's top-level GET redirect to the callback; scoping it to the flow's
 * path keeps it off every other request.
 */
export function flowCookieOptions(path: string, maxAge = 600) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path,
    maxAge,
  };
}
