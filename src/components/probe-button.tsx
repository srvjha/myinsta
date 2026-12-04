'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Loader2, RadioTower } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Metric availability shifts under us, so the probe is re-runnable. */
export function ProbeButton({ disabled }: { disabled?: boolean }) {
  const router = useRouter();
  const [status, setStatus] = useState<'idle' | 'running'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  async function run() {
    setStatus('running');
    setMessage(null);
    const res = await fetch('/api/ig/probe', { method: 'POST' });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    setStatus('idle');
    setMessage(res.ok ? 'Capability list updated.' : (body.error ?? 'The probe failed.'));
    if (res.ok) router.refresh();
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button variant="secondary" onClick={run} disabled={disabled || status === 'running'}>
        {status === 'running' ? (
          <Loader2 aria-hidden="true" className="animate-spin" />
        ) : (
          <RadioTower aria-hidden="true" />
        )}
        {status === 'running' ? 'Probing…' : 'Probe Metric Availability'}
      </Button>
      <p aria-live="polite" className="text-sm text-[var(--fg-muted)]">
        {message}
      </p>
    </div>
  );
}
