'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { FlaskConical, MoreHorizontal, Pencil, Play, BarChart3, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Toggle } from '@/components/ui/toggle';
import { cn } from '@/lib/utils';

type RunSummary = {
  error?: string;
  errors?: string[];
  automations?: { matched: number; sent: number; dryRun: number; failed: number; errors: string[] }[];
};

/**
 * The calls every automation control makes, with one busy flag and one
 * message, so the list row and the report header behave the same.
 */
export function useAutomationActions(onMessage: (text: string, failed: boolean) => void) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  async function call(method: 'PATCH' | 'DELETE' | 'PUT', key: string, query = '', body?: unknown) {
    setBusy(key);
    try {
      const res = await fetch(`/api/automations${query}`, {
        method,
        ...(body
          ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
          : {}),
      });
      const payload = (await res.json().catch(() => ({}))) as RunSummary;
      if (!res.ok) {
        onMessage(payload.error ?? 'That did not work. Try again.', true);
        return null;
      }
      router.refresh();
      return payload;
    } catch {
      onMessage('Could not reach the server. Check your connection and try again.', true);
      return null;
    } finally {
      setBusy(null);
    }
  }

  return {
    busy,
    setActive: (id: number, active: boolean) => call('PATCH', `act-${id}`, '', { id, active }),
    setDryRun: (id: number, dryRun: boolean) => call('PATCH', `dry-${id}`, '', { id, dryRun }),
    remove: (id: number) => call('DELETE', `del-${id}`, `?id=${id}`),
    async test(id: number) {
      const payload = await call('PUT', `run-${id}`, `?id=${id}&dryRun=1`);
      if (!payload) return;
      const first = payload.automations?.[0];
      // A mailbox-level problem belongs to no single rule, so it would
      // otherwise vanish, and "missing scope" is the failure worth seeing.
      const problem = first?.errors[0] ?? payload.errors?.[0];
      onMessage(
        first
          ? `Test run: ${first.matched} comment(s) matched, ${first.dryRun} would have been sent, ${first.failed} failed.` +
              (problem ? ` ${problem}` : '')
          : (problem ?? 'Test run: nothing matched.'),
        Boolean(problem),
      );
    },
  };
}

export type AutomationActions = ReturnType<typeof useAutomationActions>;

export function AutomationSwitch({
  id,
  name,
  active,
  actions,
  className,
}: {
  id: number;
  name: string;
  active: boolean;
  actions: AutomationActions;
  className?: string;
}) {
  return (
    <Toggle
      checked={active}
      disabled={actions.busy === `act-${id}`}
      label={`${active ? 'Pause' : 'Turn on'} ${name}`}
      onChange={(next) => void actions.setActive(id, next)}
      className={className}
    />
  );
}

/**
 * Everything else about a rule, behind "…". Delete asks once, inside the
 * menu, rather than opening a dialog on top of a menu.
 */
export function AutomationMenu({
  id,
  name,
  dryRun,
  actions,
  onDeleted,
  showView = false,
}: {
  id: number;
  name: string;
  dryRun: boolean;
  actions: AutomationActions;
  onDeleted?: () => void;
  showView?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);

  return (
    <DropdownMenu onOpenChange={(open) => !open && setConfirming(false)}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`More actions for ${name}`}>
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {showView ? (
          <DropdownMenuItem asChild>
            <Link href={`/automations/${id}`}>
              <BarChart3 aria-hidden="true" />
              View report
            </Link>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem asChild>
          <Link href={`/automations/${id}/edit`}>
            <Pencil aria-hidden="true" />
            Edit
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={actions.busy === `run-${id}`}
          onSelect={() => void actions.test(id)}
        >
          <Play aria-hidden="true" />
          Test on recent comments
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void actions.setDryRun(id, !dryRun)}>
          <FlaskConical aria-hidden="true" />
          {dryRun ? 'Leave test mode' : 'Switch to test mode'}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          tone="danger"
          onSelect={(e) => {
            if (!confirming) {
              e.preventDefault();
              setConfirming(true);
              return;
            }
            void actions.remove(id).then((ok) => ok && onDeleted?.());
          }}
          className={cn(confirming && 'font-semibold')}
        >
          <Trash2 aria-hidden="true" />
          {confirming ? 'Click again to delete' : 'Delete'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
