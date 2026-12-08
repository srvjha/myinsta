import Image from 'next/image';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import {
  SESSION_COOKIE,
  checkSecret,
  isAuthenticated,
  mintSession,
  sessionCookieOptions,
} from '@/lib/auth';
import { isAuthDisabled } from '@/lib/env';
import { getGoogleLoginStatus } from '@/lib/google-auth';
import { safeNextPath } from '@/lib/oauth';

export const metadata: Metadata = { title: 'Sign In' };

async function signIn(formData: FormData) {
  'use server';
  const { cookies } = await import('next/headers');
  const secret = String(formData.get('secret') ?? '');
  const next = String(formData.get('next') ?? '/');
  const suffix = next === '/' ? '' : `&next=${encodeURIComponent(next)}`;

  if (!checkSecret(secret)) redirect(`/login?error=1${suffix}`);

  const session = mintSession();
  const jar = await cookies();
  jar.set(SESSION_COOKIE, session.value, sessionCookieOptions(session.maxAge));
  // `//host` and `/\host` are protocol-relative to browsers: same-site paths only.
  redirect(safeNextPath(next));
}

/** Outcomes of the Google flow, sent back here as `?error=google_*`. */
const GOOGLE_ERRORS: Record<string, string> = {
  google_denied: 'That Google account is not allowed to sign in here.',
  google_unverified: 'That Google account has no verified email address.',
  google_cancelled: 'Google sign-in was cancelled.',
  google_state: 'That sign-in attempt expired or did not match. Please try again.',
  google_failed: 'Google sign-in failed. Try again, or use the app secret.',
  google_disabled: 'Google sign-in is not configured on this server.',
  google_no_allowlist: 'Google sign-in is refusing every account because ALLOWED_EMAILS is empty.',
};

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="size-5">
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.3-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.3-.4-3.5z"
      />
    </svg>
  );
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  // Nothing to sign into when the login screen is turned off.
  if (isAuthDisabled() || (await isAuthenticated())) redirect('/');
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const google = getGoogleLoginStatus();
  const secretError = params.error === '1';
  const googleError = params.error ? (GOOGLE_ERRORS[params.error] ?? null) : null;
  const googleHref =
    next === '/' ? '/api/auth/google' : `/api/auth/google?next=${encodeURIComponent(next)}`;

  // With Google on, the secret form is the fallback: secondary and folded away.
  const secretForm = (
    <form action={signIn} className={`${google.enabled ? 'mt-4' : 'mt-6'} flex flex-col gap-4`}>
      <input type="hidden" name="next" value={next} />
      <Field
        id="secret"
        label="App Secret"
        error={secretError ? 'That secret does not match. Try again.' : null}
        hint="Your APP_SECRET, or IG_APP_SECRET if you did not set one."
      >
        <Input
          id="secret"
          name="secret"
          type="password"
          required
          autoComplete="current-password"
          spellCheck={false}
          placeholder="Paste your APP_SECRET…"
        />
      </Field>
      <Button type="submit" variant={google.enabled ? 'secondary' : 'primary'} size="lg">
        Sign In
      </Button>
    </form>
  );

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="card w-full max-w-sm px-5 py-6">
        <div className="flex items-center gap-2.5">
          <Image src="/logo.png" alt="" width={40} height={40} priority className="size-10 shrink-0" />
          <div>
            <h1 className="text-base font-bold tracking-tight" translate="no">
              myinsta
            </h1>
            <p className="text-xs text-[var(--fg-subtle)]">Single-user analytics console</p>
          </div>
        </div>

        {googleError ? (
          <p
            role="alert"
            className="mt-5 rounded-lg border-l-4 border-[var(--bad)] bg-[var(--bad-soft)] px-3 py-2 text-sm text-[var(--fg)]"
          >
            {googleError}
          </p>
        ) : null}

        {google.enabled ? (
          <div className="mt-6 flex flex-col gap-2">
            {google.hasAllowList ? (
              <Button asChild variant="primary" size="lg">
                <a href={googleHref}>
                  <GoogleMark />
                  Continue with Google
                </a>
              </Button>
            ) : (
              <>
                <Button variant="primary" size="lg" disabled>
                  <GoogleMark />
                  Continue with Google
                </Button>
                <p className="text-xs text-[var(--fg-subtle)]">
                  ALLOWED_EMAILS is empty, so every Google account is refused. Add your address
                  to it, or sign in with the app secret below.
                </p>
              </>
            )}
          </div>
        ) : null}

        {google.enabled ? (
          <details open={secretError || !google.hasAllowList} className="mt-5">
            <summary className="cursor-pointer text-sm font-semibold text-[var(--fg-muted)] hover:text-[var(--fg)]">
              Use app secret instead
            </summary>
            {secretForm}
          </details>
        ) : (
          secretForm
        )}
      </div>
    </div>
  );
}
