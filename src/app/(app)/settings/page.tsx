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
import { getTokenState } from '@/lib/ig/token';
import { getLastIngestRun } from '@/lib/queries';
import { formatDateTime, formatRelative } from '@/lib/utils';

export const metadata: Metadata = { title: 'Settings' };
export const dynamic = 'force-dynamic';

type MetricCapabilityRow = typeof metricCapabilities.$inferSelect;

export default async function SettingsPage() {
  const env = getEnv();
  const flags = getFeatureFlags();
  const publicOrigin = getPublicOrigin();

  const [voice, tokenState, capabilities, lastRun] = await Promise.all([
    getVoiceProfile().catch(() => null),
    getTokenState().catch(() => null),
    getCapabilityMatrix().catch(() => new Map<string, MetricCapabilityRow[]>()),
    getLastIngestRun().catch(() => null),
  ]);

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

      <Card>
        <CardHeader
          title="Instagram Connection"
          description="Long-lived tokens last 60 days. The weekly job refreshes inside the last 10."
          as="h2"
          action={<ProbeButton disabled={!tokenState} />}
        />
        <StatGrid>
          <Stat
            label="Token"
            value={tokenState ? 'Stored' : 'Missing'}
            tone={tokenState ? 'good' : 'bad'}
            hint={tokenState ? `Source: ${tokenState.source}` : 'Run `pnpm ig:token <token>`.'}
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
            // database after `ig:token`, so the env var alone said "Off" on a
            // perfectly working connection.
            value={tokenState ? 'Connected' : 'Off'}
            tone={tokenState ? 'good' : 'warn'}
            hint={tokenState ? `@ ${tokenState.igUserId}` : 'Run `pnpm ig:token <token> --store`.'}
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
