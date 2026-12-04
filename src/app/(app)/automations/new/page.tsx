import type { Metadata } from 'next';
import { AutomationBuilder } from '@/components/automation-builder';
import { loadBuilderContext } from '@/lib/automations/page-data';

export const metadata: Metadata = { title: 'New automation' };
export const dynamic = 'force-dynamic';

export default async function NewAutomationPage() {
  const { posts, handle } = await loadBuilderContext();
  return <AutomationBuilder posts={posts} handle={handle} />;
}
