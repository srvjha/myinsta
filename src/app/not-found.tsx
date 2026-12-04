import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-xl font-bold tracking-tight">Page Not Found</h1>
      <p className="max-w-prose text-sm text-[var(--fg-muted)]">
        That route does not exist in this app. If you followed a post link, the post may not have
        been ingested yet.
      </p>
      <Link href="/" className="text-sm font-semibold text-[var(--accent)] underline decoration-[var(--fg-subtle)] underline-offset-4 hover:decoration-[var(--accent)]">
        Back to Overview
      </Link>
    </main>
  );
}
