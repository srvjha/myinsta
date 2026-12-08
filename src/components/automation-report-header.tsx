'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Pencil } from 'lucide-react';
import {
  AutomationMenu,
  AutomationSwitch,
  useAutomationActions,
} from '@/components/automation-actions';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** The switch, Edit and the "…" menu on a rule's report page. */
export function AutomationReportControls({
  id,
  name,
  active,
  dryRun,
}: {
  id: number;
  name: string;
  active: boolean;
  dryRun: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const actions = useAutomationActions((text, failed) => setMessage({ text, failed }));
  const state = !active ? 'Paused' : dryRun ? 'Test mode' : 'Live';

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex items-center gap-2">
        <span
          className={cn(
            'text-sm font-medium',
            state === 'Live' ? 'text-[var(--fg)]' : state === 'Test mode' ? 'text-[var(--warn)]' : 'text-[var(--fg-muted)]',
          )}
        >
          {state}
        </span>
        <AutomationSwitch id={id} name={name} active={active} actions={actions} />
        <Button variant="secondary" className="ml-1 rounded-full" asChild>
          <Link href={`/automations/${id}/edit`}>
            <Pencil aria-hidden="true" />
            Edit
          </Link>
        </Button>
        <AutomationMenu
          id={id}
          name={name}
          dryRun={dryRun}
          actions={actions}
          onDeleted={() => router.push('/automations')}
        />
      </div>
      {message ? (
        <p
          role="status"
          className={cn('max-w-md text-right text-xs', message.failed ? 'text-[var(--bad)]' : 'text-[var(--fg-muted)]')}
        >
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
