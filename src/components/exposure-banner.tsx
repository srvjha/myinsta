import { ShieldAlert } from 'lucide-react';

/**
 * Auth is off on a real deployment, which means the dashboard and every route
 * that spends AI credits or publishes to Instagram is open to anyone with the URL. That is a
 * reasonable choice for a throwaway preview and a bad one for anything
 * lasting, so it is stated permanently rather than assumed intentional.
 */
export function ExposureBanner({ exposed }: { exposed: boolean }) {
  if (!exposed) return null;

  return (
    <div
      role="alert"
      className="mb-5 flex gap-3 rounded-[var(--radius-card)] border-l-4 border-[var(--bad)] bg-[var(--bad-soft)] px-4 py-3"
    >
      <ShieldAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0">
        <p className="text-sm font-bold">This Dashboard Is Publicly Accessible</p>
        <p className="mt-0.5 max-w-prose text-sm leading-relaxed">
          <code className="rounded bg-[var(--bg-sunken)] px-1 py-0.5 text-xs">DISABLE_AUTH</code> is
          on in a production build, so anyone with this URL can read your Instagram data and trigger
          the routes that spend AI credits and publish reels. Remove it from your deployment environment and
          sign in with the app secret instead.
        </p>
      </div>
    </div>
  );
}
