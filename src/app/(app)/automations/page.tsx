import type { Metadata } from 'next';
import Link from 'next/link';
import { desc } from 'drizzle-orm';
import { Plus } from 'lucide-react';
import { AutomationList, type AutomationRow } from '@/components/automation-list';
import { AutomationWebhookStatus } from '@/components/automation-webhook-status';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { db } from '@/lib/db';
import { dmAutomations } from '@/lib/db/schema';
import { EMPTY_STATS, loadAutomationStats, loadRecentFailures } from '@/lib/automations/stats';
import { getWebhookStatus } from '@/lib/automations/webhook';

export const metadata: Metadata = { title: 'Automations' };
export const dynamic = 'force-dynamic';

export default async function AutomationsPage() {
  const [automations, stats, failures, webhook] = await Promise.all([
    db.select().from(dmAutomations).orderBy(desc(dmAutomations.createdAt)).catch(() => []),
    loadAutomationStats(),
    loadRecentFailures(),
    getWebhookStatus(),
  ]);

  const rows: AutomationRow[] = automations.map((rule) => ({
    ...rule,
    stats: stats.get(rule.id) ?? EMPTY_STATS,
    recentFailures: failures.get(rule.id) ?? 0,
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Automations"
        description="Reply to comments and DMs with a message, automatically. Open one to see its full report."
        actions={
          <Button variant="primary" className="rounded-full px-4" asChild>
            <Link href="/automations/new">
              <Plus aria-hidden="true" />
              New automation
            </Link>
          </Button>
        }
      />

      <AutomationList automations={rows} />

      <AutomationWebhookStatus status={webhook} />
    </div>
  );
}
