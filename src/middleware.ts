import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, looksUnexpired } from '@/lib/session';

/**
 * Edge middleware only routes; it never authenticates. It checks that a
 * session cookie is present and unexpired, and the HMAC is verified on the
 * Node runtime by every page layout and API route — APP_SECRET must not be
 * read in the Edge bundle.
 *
 * This file must live at `src/middleware.ts`, not the project root, because
 * the app uses a `src` directory. At the root Next silently ignores it.
 *
 * Cron routes authenticate themselves with CRON_SECRET and are skipped here.
 * The Instagram webhook authenticates every delivery by its HMAC signature
 * (and the handshake by its verify token), because Meta cannot sign in. For
 * the same reason /api/media/public serves a queued post's media to anyone
 * holding its random token.
 */
const PUBLIC_PREFIXES = [
  '/welcome',
  '/privacy',
  '/login',
  '/api/auth/login',
  // Sign in with Google: the start and the callback both run signed out. The
  // callback proves itself with the state cookie and Google's answer.
  '/api/auth/google',
  '/api/cron',
  '/api/webhooks/',
  '/api/health',
  // Instagram fetches queued reels and covers from here; the random token on
  // the row is the credential. See the route for what it will serve.
  '/api/media/public/',
  '/_next',
  '/favicon',
];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Auth bypassed: send the root straight to the dashboard and let every
  // other route through. Read from process.env directly because getEnv()
  // pulls zod and node built-ins that the Edge bundle cannot carry.
  if (process.env.DISABLE_AUTH === 'true' || process.env.DISABLE_AUTH === '1') {
    if (pathname === '/welcome' || pathname === '/login') {
      const url = req.nextUrl.clone();
      url.pathname = '/';
      url.search = '';
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return NextResponse.next();

  if (!looksUnexpired(req.cookies.get(SESSION_COOKIE)?.value)) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const url = req.nextUrl.clone();
    // The root is the marketing page for a stranger and the dashboard for the
    // owner; a deep link goes straight to sign-in and returns afterwards.
    url.pathname = pathname === '/' ? '/welcome' : '/login';
    url.search = pathname === '/' ? '' : `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

/**
 * The upload route is deliberately NOT matched.
 *
 * Next buffers the request body for anything that passes through middleware,
 * capped by `experimental.middlewareClientMaxBodySize` — 10 MiB by default.
 * A reel that exceeded it arrived silently TRUNCATED rather than rejected:
 * ffprobe still read the header, so the job looked fine, and the failure only
 * surfaced later as Whisper refusing an empty audio file. The route does its
 * own auth check on the Node runtime, so skipping middleware costs nothing.
 */
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|api/captions/upload|.*\\.png$|.*\\.svg$).*)',
  ],
};
