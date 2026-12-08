import type { Metadata } from 'next';
import { ProbeButton } from '@/components/probe-button';
import { VoiceProfileForm } from '@/components/voice-profile-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Empty } from '@/components/ui/empty';
import { Stat, StatGrid } from '@/components/ui/stat';
import { getVoiceProfile } from '@/lib/ai/voice';
import { getEnv, getFeatureFlags, getPublicOrigin } from '@/lib/env';
import { getCapabilityMatrix } from '@/lib/ig/capabilities';
import type { metricCapabilities } from '@/lib/db/schema';
import { getConnection } from '@/lib/ig/connect';
import { getTokenState } from '@/lib/ig/token';
import { getProfile } from '@/lib/profile';
import { getLastIngestRun } from '@/lib/queries';
import { formatDateTime, formatRelative } from '@/lib/utils';

export const metadata: Metadata = { title: 'Settings' };
export const dynamic = 'force-dynamic';

type MetricCapabilityRow = typeof metricCapabilities.$inferSelect;

type ConnectParams = { ig?: string; reason?: string; webhooks?: string; scopes?: string };

const CONNECT_ERRORS: Record<string, string> = {
  cancelled: 'Instagram connection was cancelled. Nothing was changed.',
  denied: 'Instagram refused the connection request. Nothing was changed.',
  state: 'That connection attempt expired or did not match. Please try again.',
  failed:
    'Could not finish connecting Instagram. Check IG_APP_ID, IG_APP_SECRET and the OAuth redirect URI in the Meta dashboard; the server log has the details.',
  not_configured: 'Set IG_APP_ID and IG_APP_SECRET before connecting Instagram.',
};

/** The outcome of the Connect Instagram round trip, from the callback's redirect. */
function connectNotice(params: ConnectParams, username: string | null) {
  if (params.ig === 'connected') {
    const lines = [username ? `Instagram connected as @${username}.` : 'Instagram connected.'];
    if (params.scopes === 'partial') {
      lines.push(
        'Some permissions were not granted, so parts of the app will not work. Reconnect and approve all of them.',
      );
    }
    if (params.webhooks === 'failed') {
      lines.push(
        'Subscribing the account to webhooks failed; automations fall back to the poll. Retry with Subscribe account on Automations.',
      );
    }
    const ok = lines.length === 1;
    return { ok, text: lines.join(' ') };
  }
  if (params.ig === 'error') {
    return { ok: false, text: CONNECT_ERRORS[params.reason ?? ''] ?? CONNECT_ERRORS.failed };
  }
  return null;
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<ConnectParams>;
}) {
  const env = getEnv();
  const flags = getFeatureFlags();
  const publicOrigin = getPublicOrigin();
  const igConfigured = Boolean(env.IG_APP_ID && env.IG_APP_SECRET);

  const [params, voice, tokenState, capabilities, lastRun, connection, profile] = await Promise.all([
    searchParams,
    getVoiceProfile().catch(() => null),
    getTokenState().catch(() => null),
    getCapabilityMatrix().catch(() => new Map<string, MetricCapabilityRow[]>()),
    getLastIngestRun().catch(() => null),
    getConnection().catch(() => null),
    getProfile().catch(() => null),
  ]);

  // The handle recorded when the token was installed, if it is for the stored
  // account; otherwise whatever the last ingest saw.
  const username = tokenState
    ? connection && connection.igUserId === tokenState.igUserId
      ? connection.username
      : (profile?.username ?? null)
    : null;
  const notice = connectNotice(params, username);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Settings</h1>
          <p className="mt-0.5 text-sm text-[var(--fg-muted)]">
            Connection health, metric capabilities and the caption voice profile.
          </p>
        </div>
        <form action="/api/auth/logout" method="post">
          <Button type="submit" variant="ghost" size="sm">
            Sign Out
          </Button>
        </form>
      </header>

      {notice ? (
        <p
          role={notice.ok ? 'status' : 'alert'}
          className={`rounded-[var(--radius-card)] border-l-4 px-4 py-3 text-sm text-[var(--fg)] ${
            notice.ok
              ? 'border-[var(--good)] bg-[var(--good-soft)]'
              : 'border-[var(--warn)] bg-[var(--warn-soft)]'
          }`}
        >
          {notice.text}
        </p>
      ) : null}

      <Card>
        <CardHeader
          title="Instagram Connection"
          description="Long-lived tokens last 60 days. The weekly job refreshes inside the last 10."
          as="h2"
          action={
            <div className="flex flex-wrap items-center gap-2">
              {igConfigured ? (
                <Button asChild variant={tokenState ? 'secondary' : 'primary'} size="sm">
                  <a href="/api/ig/oauth/start">{tokenState ? 'Reconnect' : 'Connect Instagram'}</a>
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  disabled
                  title="Set IG_APP_ID and IG_APP_SECRET first"
                >
                  Connect Instagram
                </Button>
              )}
              <ProbeButton disabled={!tokenState} />
            </div>
          }
        />
        <StatGrid>
          <Stat
            label="Account"
            value={tokenState ? (username ? `@${username}` : 'Connected') : 'Missing'}
            tone={tokenState ? 'good' : 'bad'}
            hint={
              tokenState
                ? `Token source: ${tokenState.source}`
                : igConfigured
                  ? 'Click Connect Instagram.'
                  : 'Set IG_APP_ID and IG_APP_SECRET, then Connect Instagram.'
            }
          />
          <Stat
            label="Expires"
            value={tokenState?.expiresAt ? formatRelative(tokenState.expiresAt) : 'Unknown'}
            tone={
              tokenState?.daysRemaining !== null && (tokenState?.daysRemaining ?? 99) <= 10
                ? 'warn'
                : 'neutral'
            }
            hint={
              tokenState?.expiresAt
                ? formatDateTime(tokenState.expiresAt, env.TIMEZONE)
                : 'Only known after a refresh or exchange.'
            }
          />
          <Stat
            label="Last Refreshed"
            value={tokenState?.lastRefreshedAt ? formatRelative(tokenState.lastRefreshedAt) : '—'}
            hint={tokenState?.lastError ? tokenState.lastError : undefined}
            tone={tokenState?.lastError ? 'bad' : 'neutral'}
          />
          <Stat
            label="Last Ingest"
            value={lastRun ? formatRelative(lastRun.startedAt) : 'Never'}
            tone={lastRun && !lastRun.ok ? 'warn' : 'neutral'}
            hint={
              lastRun
                ? `${lastRun.mediaSnapshotted ?? 0} snapshots, ${lastRun.nullMetricCount ?? 0} null metrics`
                : 'The GitHub Actions workflow calls the ingest route hourly.'
            }
          />
        </StatGrid>
      </Card>

      <Card>
        <CardHeader
          title="Metric Capabilities"
          description="What this account’s API actually returns. Anything unsupported is skipped rather than retried into rate-limit exhaustion."
          as="h2"
        />
        <CardBody>
          {capabilities.size === 0 ? (
            <Empty title="Never probed">
              Run the probe once Instagram is connected and at least one post is stored. Until then
              the ingest asks for the full metric list and stores nulls for whatever is missing.
            </Empty>
          ) : (
            <div className="flex flex-col gap-4">
              {[...capabilities.entries()].map(([scope, rows]) => (
                <div key={scope}>
                  <h3 className="text-xs font-semibold tracking-wide text-[var(--fg-muted)] uppercase">
                    {scope}
                  </h3>
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {rows.map((row) => (
                      <li key={row.metric}>
                        <Badge
                          tone={row.supported ? 'good' : 'bad'}
                          title={
                            row.lastError ??
                            (row.variant ? `Returned via ${row.variant}` : undefined)
                          }
                        >
                          {row.metric}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Voice Profile"
          description="Loaded into every caption generation on Create. This is a hard requirement, not a preference."
          as="h2"
        />
        <CardBody>
          {voice ? (
            <VoiceProfileForm initial={voice} />
          ) : (
            <Empty title="Voice profile unavailable">
              The database could not be reached, so the profile could not be loaded.
            </Empty>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Feature Availability" as="h2" />
        <StatGrid>
          <Stat
            label="Instagram"
            // The stored token is the source of truth: IG_USER_ID lives in the
            // database after connecting, so the env var alone said "Off" on a
            // perfectly working connection.
            value={tokenState ? 'Connected' : 'Off'}
            tone={tokenState ? 'good' : 'warn'}
            hint={
              tokenState
                ? username
                  ? `@${username}`
                  : `ID ${tokenState.igUserId}`
                : 'Connect Instagram above, or run `pnpm ig:token <token> --store`.'
            }
          />
          <Stat
            label="OpenAI"
            value={flags.openai ? 'Configured' : 'Off'}
            tone={flags.openai ? 'good' : 'warn'}
            hint={
              flags.openai
                ? `Captions and hashtags on ${env.OPENAI_MODEL}`
                : 'Set ENABLE_OPENAI=true and OPENAI_API_KEY.'
            }
          />
          <Stat
            label="Video Hosting"
            value={publicOrigin ? 'This server' : flags.fal ? 'fal.ai' : 'Off'}
            tone={publicOrigin || flags.fal ? 'good' : 'warn'}
            hint={
              publicOrigin
                ? `Instagram fetches reels and covers from ${publicOrigin}`
                : flags.fal
                  ? 'APP_URL is not public https, so media is uploaded to fal storage'
                  : 'Publishing needs APP_URL on public https, or ENABLE_FAL=true and FAL_KEY.'
            }
          />
        </StatGrid>
      </Card>
    </div>
  );
}
