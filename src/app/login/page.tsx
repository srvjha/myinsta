import Image from 'next/image';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { SESSION_COOKIE, checkSecret, isAuthenticated, mintSession } from '@/lib/auth';
import { isAuthDisabled } from '@/lib/env';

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
  jar.set(SESSION_COOKIE, session.value, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: session.maxAge,
  });
  // `//host` and `/\host` are protocol-relative to browsers: same-site paths only.
  redirect(/^\/(?![/\\])/.test(next) ? next : '/');
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  // Nothing to sign into when the login screen is turned off.
  if (isAuthDisabled() || (await isAuthenticated())) redirect('/');
  const params = await searchParams;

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

        <form action={signIn} className="mt-6 flex flex-col gap-4">
          <input type="hidden" name="next" value={params.next ?? '/'} />
          <Field
            id="secret"
            label="App Secret"
            error={params.error ? 'That secret does not match. Try again.' : null}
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
          <Button type="submit" variant="primary" size="lg">
            Sign In
          </Button>
        </form>
      </div>
    </div>
  );
}
