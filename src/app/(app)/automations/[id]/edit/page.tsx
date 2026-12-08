import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { AutomationBuilder } from '@/components/automation-builder';
import { db } from '@/lib/db';
import { dmAutomations } from '@/lib/db/schema';
import { draftFromRow } from '@/lib/automations/draft';
import { loadBuilderContext } from '@/lib/automations/page-data';

export const metadata: Metadata = { title: 'Edit automation' };
export const dynamic = 'force-dynamic';

export default async function EditAutomationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const automationId = Number(id);
  if (!Number.isInteger(automationId)) notFound();

  const [context, [row]] = await Promise.all([
    loadBuilderContext(),
    db.select().from(dmAutomations).where(eq(dmAutomations.id, automationId)).limit(1),
  ]);
  if (!row) notFound();

  return (
    <AutomationBuilder
      posts={context.posts}
      handle={context.handle}
      initial={draftFromRow(row)}
      automationId={automationId}
      status={{ active: row.active, dryRun: row.dryRun }}
    />
  );
}
