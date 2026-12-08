import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { AutomationActivity } from '@/components/automation-activity';
import { AutomationReportControls } from '@/components/automation-report-header';
import { DailyDms } from '@/components/charts/daily-dms';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { StatStrip } from '@/components/ui/stat-strip';
import { db } from '@/lib/db';
import { dmAutomations } from '@/lib/db/schema';
import { loadAutomationReport } from '@/lib/automations/stats';
import { TRIGGERS } from '@/lib/automations/kinds';
import { formatCount, formatDate, formatPercent, formatRelative, truncate } from '@/lib/utils';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

async function load(id: string) {
  const automationId = Number(id);
  if (!Number.isInteger(automationId)) return null;
  const [row] = await db
    .select()
    .from(dmAutomations)
    .where(eq(dmAutomations.id, automationId))
    .limit(1)
    .catch(() => []);
  return row ?? null;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const row = await load((await params).id);
  return { title: row ? row.name : 'Automation' };
}

function pct(part: number, whole: number) {
  return whole > 0 ? formatPercent(part / whole, 0) : '—';
}

export default async function AutomationReportPage({ params }: Params) {
  const rule = await load((await params).id);
  if (!rule) notFound();

  const report = await loadAutomationReport(rule.id);
  const { stats } = report;
  const keywords = (rule.keywords?.length ? rule.keywords : [rule.keyword]).filter(Boolean);
  const trigger = TRIGGERS.find((t) => t.id === rule.triggerType);
  const last30 = report.daily.reduce((n, d) => n + d.sent, 0);

  const funnel = [
    { label: 'Matched', value: stats.matched, note: 'comments with a keyword' },
    { label: 'Sent', value: stats.sent, note: pct(stats.sent, stats.matched) + ' of matched' },
    { label: 'Tapped', value: stats.taps, note: pct(stats.taps, stats.sent) + ' of sent' },
    { label: 'Replied', value: stats.replies, note: pct(stats.replies, stats.sent) + ' of sent' },
  ];
  const top = Math.max(1, stats.matched);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        before={
          <Link
            href="/automations"
            className="inline-flex w-fit items-center gap-1.5 text-sm text-[var(--fg-muted)] hover:text-[var(--fg)]"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            All automations
          </Link>
        }
        title={rule.name}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{trigger?.label ?? rule.triggerType}</span>
            <span className="flex flex-wrap gap-1">
              {keywords.map((k) => (
                <span
                  key={k}
                  className="rounded-md bg-[var(--flat-soft)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--fg-muted)]"
                >
                  {k}
                </span>
              ))}
            </span>
          </span>
        }
        actions={
          <AutomationReportControls
            id={rule.id}
            name={rule.name}
            active={Boolean(rule.active)}
            dryRun={Boolean(rule.dryRun)}
          />
        }
      />

      <StatStrip
        items={[
          { label: 'DMs sent', value: formatCount(stats.sent), hint: `${formatCount(last30)} in the last 30 days` },
          { label: 'Tap rate', value: pct(stats.taps, stats.sent), hint: `${formatCount(stats.taps)} tapped the button` },
          { label: 'Reply rate', value: pct(stats.replies, stats.sent), hint: `${formatCount(stats.replies)} wrote back` },
          { label: 'Follow-ups', value: formatCount(report.followUps), hint: rule.followUpEnabled ? 'Sent after no reply' : 'Turned off' },
          {
            label: 'Failed',
            value: formatCount(stats.failed),
            tone: stats.failed > 0 ? 'bad' : 'neutral',
            hint: stats.lastActivity ? `Last activity ${formatRelative(stats.lastActivity)}` : 'No activity yet',
          },
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader
            title="DMs per day"
            description="Last 30 days. The coloured part of each bar is people who tapped the button."
          />
          <CardBody>
            <DailyDms points={report.daily} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Funnel" description="Where people drop off, all time." />
          <CardBody>
            <dl className="flex flex-col gap-3.5">
              {funnel.map((stage, i) => (
                <div key={stage.label}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <dt className="font-medium">{stage.label}</dt>
                    <dd className="tnum font-semibold">{formatCount(stage.value)}</dd>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--flat-soft)]">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, (stage.value / top) * 100)}%`,
                        background: i >= 2 ? 'var(--on)' : 'var(--fg-muted)',
                      }}
                    />
                  </div>
                  <dd className="mt-1 text-xs text-[var(--fg-subtle)]">{stage.note}</dd>
                </div>
              ))}
            </dl>
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="By post" description="Which posts brought the comments." />
          {report.posts.length === 0 ? (
            <CardBody>
              <p className="text-sm text-[var(--fg-muted)]">No comments matched on any post yet.</p>
            </CardBody>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-left text-xs text-[var(--fg-muted)]">
                    <th scope="col" className="px-4 py-2 font-medium">Post</th>
                    <th scope="col" className="w-16 px-2 py-2 text-right font-medium">Sent</th>
                    <th scope="col" className="w-20 px-2 py-2 text-right font-medium">Tapped</th>
                    <th scope="col" className="w-24 px-4 py-2 text-right font-medium whitespace-nowrap">Tap rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {report.posts.map((post) => (
                    <tr key={post.mediaId}>
                      <td className="max-w-0 px-4 py-2.5">
                        <span className="block truncate">
                          {post.permalink ? (
                            <a
                              href={post.permalink}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex max-w-full items-center gap-1 hover:underline"
                            >
                              <span className="truncate">{truncate(post.caption ?? 'Untitled post', 60)}</span>
                              <ExternalLink aria-hidden="true" className="size-3 shrink-0 text-[var(--fg-subtle)]" />
                            </a>
                          ) : (
                            truncate(post.caption ?? post.mediaId, 60)
                          )}
                        </span>
                        {post.publishedAt ? (
                          <span className="text-xs text-[var(--fg-subtle)]">{formatDate(post.publishedAt)}</span>
                        ) : null}
                      </td>
                      <td className="tnum px-2 py-2.5 text-right">{formatCount(post.sent)}</td>
                      <td className="tnum px-2 py-2.5 text-right">{formatCount(post.taps)}</td>
                      <td className="tnum px-4 py-2.5 text-right font-semibold">{pct(post.taps, post.sent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="What it sends" description="Edit the automation to change any of this." />
          <CardBody className="flex flex-col gap-3 text-sm">
            {rule.openingEnabled ? (
              <MessageBubble label="Opening message" button={rule.openingButton ?? undefined}>
                {rule.openingText ?? ''}
              </MessageBubble>
            ) : null}
            <MessageBubble label={rule.openingEnabled ? 'After they tap' : 'DM'} link={rule.link ?? undefined}>
              {rule.dmText}
            </MessageBubble>
            {rule.followUpEnabled && rule.followUpText ? (
              <MessageBubble label="Follow-up">{rule.followUpText}</MessageBubble>
            ) : null}
            <p className="text-xs text-[var(--fg-subtle)]">
              {rule.requireFollow ? 'Asks people to follow first. ' : ''}
              Daily limit {formatCount(rule.dailyCap)} DMs.
            </p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Activity" description="Newest first, up to 200." />
        <AutomationActivity sends={report.sends} />
      </Card>
    </div>
  );
}

function MessageBubble({
  label,
  children,
  button,
  link,
}: {
  label: string;
  children: React.ReactNode;
  button?: string;
  link?: string;
}) {
  return (
    <div>
      <p className="mb-1 text-xs text-[var(--fg-subtle)]">{label}</p>
      <div className="max-w-md rounded-2xl rounded-tl-md bg-[var(--bg-sunken)] px-3.5 py-2.5 leading-relaxed whitespace-pre-wrap">
        {children}
        {link ? <span className="mt-1 block truncate text-xs text-[var(--fg-muted)]">{link}</span> : null}
        {button ? (
          <span className="mt-2 block rounded-lg border border-[var(--border-strong)] bg-[var(--bg-raised)] px-3 py-1.5 text-center text-xs font-semibold">
            {button}
          </span>
        ) : null}
      </div>
    </div>
  );
}
