'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[myinsta]', error);
  }, [error]);

  const isEnvError = error.message.includes('Invalid environment configuration');
  const isDbError =
    error.message.includes('ECONNREFUSED') ||
    error.message.includes('does not exist') ||
    error.message.includes('relation');

  return (
    <main className="flex min-h-dvh flex-col items-start justify-center gap-3 px-6">
      <h1 className="text-xl font-bold tracking-tight">Something Broke</h1>
      <p className="max-w-prose text-sm leading-relaxed text-[var(--fg-muted)]">
        {isEnvError
          ? 'The environment is not fully configured. Copy .env.example to .env and fill in DATABASE_URL, APP_SECRET and CRON_SECRET.'
          : isDbError
            ? 'The database is unreachable or unmigrated. Start it with `docker compose up -d`, then run `pnpm db:migrate`.'
            : 'An unexpected error occurred. The details are in the server log.'}
      </p>
      <pre className="max-w-full overflow-auto rounded-lg bg-[var(--bg-sunken)] p-3 text-xs">
        {error.message}
      </pre>
      <Button variant="primary" onClick={reset}>
        Try Again
      </Button>
    </main>
  );
}
