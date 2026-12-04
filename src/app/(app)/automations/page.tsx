import type { Metadata } from 'next';
import Link from 'next/link';
import { desc } from 'drizzle-orm';
import { Plus } from 'lucide-react';
import { AutomationList, type AutomationRow } from '@/components/automation-list';
import { AutomationWebhookStatus } from '@/components/automation-webhook-status';
import { Button } from '@/components/ui/button';
import { db } from '@/lib/db';
import { dmAutomations, dmSends } from '@/lib/db/schema';
import { EMPTY_STATS, loadAutomationStats } from '@/lib/automations/stats';
import { getWebhookStatus } from '@/lib/automations/webhook';

export const metadata: Metadata = { title: 'Automations' };
export const dynamic = 'force-dynamic';

export default async function AutomationsPage() {
  const [automations, sends, stats, webhook] = await Promise.all([
    db.select().from(dmAutomations).orderBy(desc(dmAutomations.createdAt)).catch(() => []),
    db.select().from(dmSends).orderBy(desc(dmSends.createdAt)).limit(100).catch(() => []),
    loadAutomationStats(),
    getWebhookStatus(),
  ]);

  const rows: AutomationRow[] = automations.map((rule) => ({
    ...rule,
    stats: stats.get(rule.id) ?? EMPTY_STATS,
  }));

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Automations</h1>
          <p className="mt-0.5 max-w-prose text-sm leading-relaxed text-[var(--fg-muted)]">
            Your captions already say &ldquo;comment DNS&rdquo; and &ldquo;comment PDF&rdquo;. This
            answers them for you. Worth doing beyond the time saved: a DM exchange is one of the
            few things that reliably pulls someone to your profile, which is the step the funnel
            says is weakest.
          </p>
        </div>

        <Button variant="primary" asChild>
          <Link href="/automations/new">
            <Plus aria-hidden="true" />
            New automation
          </Link>
        </Button>
      </header>

      <AutomationWebhookStatus status={webhook} />

      <AutomationList automations={rows} sends={sends} />
    </div>
  );
}
