'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Check, ChevronDown, Copy, Loader2, Radio, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { WebhookStatus } from '@/lib/automations/webhook';
import { cn, formatRelative } from '@/lib/utils';

type Health = { tone: 'good' | 'warn' | 'bad' | 'neutral'; label: string; line: string };

/** One sentence on whether replies are instant or waiting for the poll. */
function healthOf(status: WebhookStatus): Health {
  if (status.rejected) {
    return {
      tone: 'bad',
      label: 'Rejecting deliveries',
      line: `Meta is calling, but ${status.rejected.reason.toLowerCase()} Set META_APP_SECRET to the app secret under App settings → Basic.`,
    };
  }
  if (!status.verifyTokenSet) {
    return {
      tone: 'neutral',
      label: 'Polling only',
      line: 'Webhooks are not configured, so replies go out on the 30-minute poll. Set IG_WEBHOOK_VERIFY_TOKEN to make them instant.',
    };
  }
  if (status.subscription && !status.subscription.ok) {
    return { tone: 'bad', label: 'Not subscribed', line: status.subscription.error ?? 'Subscribing failed.' };
  }
  if (status.missingFields.length > 0) {
    return {
      tone: 'warn',
      label: 'Not subscribed',
      line: `The account is not sending ${status.missingFields.join(', ')} yet. Subscribe below; until then the poll answers.`,
    };
  }
  if (!status.lastReceivedAt) {
    return {
      tone: 'warn',
      label: 'Waiting for first event',
      line: 'Subscribed, but nothing has arrived. Real events only flow once the Meta app is Live.',
    };
  }
  if (status.failed24h > 0) {
    return {
      tone: 'warn',
      label: 'Live, with errors',
      line: `${status.failed24h} of ${status.received24h} deliveries in the last day failed to process. The poll retries them.`,
    };
  }
  return {
    tone: 'good',
    label: 'Live',
    line: 'Comments and DMs are answered within seconds. The 30-minute poll still runs as a safety net.',
  };
}

/**
 * Webhook health, folded to one line. Opens to the setup values, because the
 * two things you need from here — the Callback URL and a subscribe button —
 * are needed once and then never again.
 */
export function AutomationWebhookStatus({ status }: { status: WebhookStatus }) {
  const router = useRouter();
  const health = healthOf(status);
  const [open, setOpen] = useState(health.tone === 'bad' || health.tone === 'warn');
  const [busy, setBusy] = useState<'subscribe' | 'check' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // APP_URL when set; otherwise the path, completed with this origin on copy
  // (reading `window` during render would differ between server and client).
  const callback = status.callbackUrl ?? status.callbackPath;
  const fullCallback = () =>
    status.callbackUrl ?? `${window.location.origin}${status.callbackPath}`;

  async function act(action: 'subscribe' | 'check') {
    setBusy(action);
    setMessage(null);
    const res = await fetch('/api/automations/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      subscription?: { ok: boolean; fields: string[]; error: string | null };
    };
    setBusy(null);
    if (body.subscription?.ok) {
      setMessage(
        body.subscription.fields.length > 0
          ? `Subscribed to ${body.subscription.fields.join(', ')}.`
          : 'Meta reports no subscribed fields.',
      );
    } else {
      setMessage(body.subscription?.error ?? body.error ?? 'That did not work.');
    }
    router.refresh();
  }

  return (
    <section className="card">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <span
          className={cn(
            'flex size-8 shrink-0 items-center justify-center rounded-full',
            health.tone === 'good' && 'bg-[var(--good-soft)] text-[var(--good)]',
            health.tone === 'warn' && 'bg-[var(--warn-soft)] text-[var(--warn)]',
            health.tone === 'bad' && 'bg-[var(--bad-soft)] text-[var(--bad)]',
            health.tone === 'neutral' && 'bg-[var(--flat-soft)] text-[var(--fg-muted)]',
          )}
        >
          <Radio aria-hidden="true" className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">Instant replies</span>
            <Badge tone={health.tone}>{health.label}</Badge>
            {status.lastReceivedAt ? (
              // Relative to now, so server and client text can differ by a tick.
              <span className="text-xs text-[var(--fg-subtle)]" suppressHydrationWarning>
                last event {formatRelative(status.lastReceivedAt)}
              </span>
            ) : null}
          </span>
          <span className="mt-0.5 block text-xs leading-relaxed text-[var(--fg-muted)]">
            {health.line}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn('size-4 shrink-0 text-[var(--fg-subtle)] transition-transform', open && 'rotate-180')}
        />
      </button>

      {open ? (
        <div className="flex flex-col gap-3 border-t border-[var(--border)] px-4 py-3.5 text-sm">
          <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[max-content_minmax(0,1fr)]">
            <dt className="text-xs font-semibold text-[var(--fg-muted)]">Callback URL</dt>
            <dd className="flex min-w-0 items-center gap-2">
              <code className="min-w-0 truncate rounded bg-[var(--bg-sunken)] px-1.5 py-0.5 text-xs">
                {callback}
              </code>
              <Button
                variant="ghost"
                size="sm"
                aria-label="Copy callback URL"
                onClick={() => {
                  void navigator.clipboard?.writeText(fullCallback()).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  });
                }}
              >
                {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              </Button>
            </dd>

            <dt className="text-xs font-semibold text-[var(--fg-muted)]">Verify token</dt>
            <dd className="text-xs text-[var(--fg-muted)]">
              {status.verifyTokenSet
                ? 'The value of IG_WEBHOOK_VERIFY_TOKEN.'
                : 'Not set — add IG_WEBHOOK_VERIFY_TOKEN to the environment first.'}
            </dd>

            <dt className="text-xs font-semibold text-[var(--fg-muted)]">Subscribed fields</dt>
            <dd className="flex flex-wrap items-center gap-1.5 text-xs">
              {status.subscription?.ok && status.subscription.fields.length > 0 ? (
                status.subscription.fields.map((field) => (
                  <Badge key={field} tone="good">
                    {field}
                  </Badge>
                ))
              ) : (
                <span className="text-[var(--fg-muted)]">
                  {status.subscription ? 'none' : 'not checked yet'}
                </span>
              )}
              {status.subscription?.checkedAt ? (
                <span className="text-[var(--fg-subtle)]" suppressHydrationWarning>
                  · checked {formatRelative(status.subscription.checkedAt)}
                </span>
              ) : null}
            </dd>

            <dt className="text-xs font-semibold text-[var(--fg-muted)]">Last 24 hours</dt>
            <dd className="text-xs text-[var(--fg-muted)]">
              {status.received24h} received
              {status.failed24h > 0 ? `, ${status.failed24h} failed` : ''}
              {status.lastSummary ? (
                <span className="mt-1 block truncate font-mono text-[11px] text-[var(--fg-subtle)]">
                  {status.lastField ? `${status.lastField}: ` : ''}
                  {status.lastSummary.split('\n')[0]}
                </span>
              ) : null}
            </dd>
          </dl>

          <ol className="list-decimal space-y-1 pl-4 text-xs leading-relaxed text-[var(--fg-muted)]">
            <li>
              Meta app → Instagram → API setup with Instagram login → Configure webhooks: paste the
              Callback URL and verify token, then tick <code>comments</code> and{' '}
              <code>messages</code>.
            </li>
            <li>Subscribe this account below (or run <code>pnpm ig:subscribe</code>).</li>
            <li>Publish the Meta app (Live). In development mode only the dashboard&rsquo;s Test button delivers.</li>
          </ol>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => act('subscribe')}
              disabled={busy !== null || !status.verifyTokenSet}
            >
              {busy === 'subscribe' ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
              Subscribe account
            </Button>
            <Button variant="secondary" size="sm" onClick={() => act('check')} disabled={busy !== null}>
              {busy === 'check' ? (
                <Loader2 aria-hidden="true" className="animate-spin" />
              ) : (
                <RefreshCw aria-hidden="true" />
              )}
              Re-check
            </Button>
            {message ? (
              <span role="status" className="text-xs text-[var(--fg-muted)]">
                {message}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
