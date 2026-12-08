import Link from 'next/link';
import { AlertTriangle, KeyRound, ShieldAlert } from 'lucide-react';
import type { TokenState } from '@/lib/ig/token';
import { formatRelative } from '@/lib/utils';

/**
 * Silent token death is the most common way tools like this rot, so an
 * expiring or failed token gets a loud banner on every page, not a log line.
 */
export function TokenBanner({
  level,
  state,
}: {
  level: 'missing' | 'error' | 'warn' | 'ok';
  state: TokenState | null;
}) {
  if (level === 'ok') return null;

  const config = {
    missing: {
      Icon: KeyRound,
      title: 'Instagram Is Not Connected',
      body: 'No access token is stored, so nothing is being collected. Use Connect Instagram in Settings (or `pnpm ig:token <token>`), then run the capability probe.',
      tone: 'border-[var(--warn)] bg-[var(--warn-soft)]',
    },
    error: {
      Icon: ShieldAlert,
      title: 'Token Refresh Failed',
      body: state?.lastError ?? 'The last refresh attempt returned an error.',
      tone: 'border-[var(--bad)] bg-[var(--bad-soft)]',
    },
    warn: {
      Icon: AlertTriangle,
      title: `Token Expires ${formatRelative(state?.expiresAt)}`,
      body: 'The weekly refresh job should renew it automatically. If it does not, refresh manually before it lapses — an expired token stops all collection silently.',
      tone: 'border-[var(--warn)] bg-[var(--warn-soft)]',
    },
  }[level];

  const { Icon } = config;

  return (
    <div
      role="alert"
      className={`mb-5 flex gap-3 rounded-[var(--radius-card)] border-l-4 px-4 py-3 ${config.tone}`}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-[var(--fg)]" />
      <div className="min-w-0">
        <p className="text-sm font-bold text-[var(--fg)]">{config.title}</p>
        <p className="mt-0.5 max-w-prose text-sm leading-relaxed break-words text-[var(--fg)]/80">
          {config.body}
        </p>
        <Link
          href="/settings"
          className="mt-1.5 inline-block text-sm font-semibold text-[var(--fg)] underline underline-offset-4"
        >
          Open Connection Settings
        </Link>
      </div>
    </div>
  );
}
