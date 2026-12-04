'use client';

import { useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import type { RetentionManual } from '@/lib/db/schema';

const POINTS = [
  { key: 'pctAt3s', label: '% At 3s' },
  { key: 'pctAt25', label: '% At 25%' },
  { key: 'pctAt50', label: '% At 50%' },
  { key: 'pctAt75', label: '% At 75%' },
  { key: 'pctAt100', label: '% At 100%' },
] as const;

/**
 * The per-second retention curve is app-only — the API exposes skip rate but
 * not the drop-off graph. This is the honest workaround: type the numbers off
 * the Instagram app screen for the posts that matter.
 */
export function RetentionForm({
  mediaId,
  initial,
}: {
  mediaId: string;
  initial: RetentionManual | null;
}) {
  const [draft, setDraft] = useState<Record<string, string>>(() => ({
    pctAt3s: initial?.pctAt3s ?? '',
    pctAt25: initial?.pctAt25 ?? '',
    pctAt50: initial?.pctAt50 ?? '',
    pctAt75: initial?.pctAt75 ?? '',
    pctAt100: initial?.pctAt100 ?? '',
    dropOffNote: initial?.dropOffNote ?? '',
  }));
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('saving');
    setError(null);

    const res = await fetch('/api/retention', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mediaId, ...draft }),
    });

    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setError(body.error ?? 'Could not save these values. Try again.');
      setStatus('error');
      return;
    }
    setStatus('saved');
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {POINTS.map((point) => (
          <Field key={point.key} id={point.key} label={point.label}>
            <Input
              id={point.key}
              name={point.key}
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step="0.1"
              value={draft[point.key]}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, [point.key]: e.target.value }));
                setStatus('idle');
              }}
              autoComplete="off"
              placeholder="62.5…"
            />
          </Field>
        ))}
      </div>

      <Field
        id="dropOffNote"
        label="Drop-Off Note"
        hint="Where the curve falls off a cliff, and what was on screen at that second."
        error={status === 'error' ? error : null}
      >
        <Textarea
          id="dropOffNote"
          name="dropOffNote"
          value={draft.dropOffNote}
          onChange={(e) => {
            setDraft((prev) => ({ ...prev, dropOffNote: e.target.value }));
            setStatus('idle');
          }}
          placeholder="Sharp drop at 0:07, right where the diagram appears…"
        />
      </Field>

      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" disabled={status === 'saving'}>
          {status === 'saving' ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
          {status === 'saving' ? 'Saving…' : 'Save Retention'}
        </Button>
        <p aria-live="polite" className="text-sm font-semibold text-[var(--good)]">
          {status === 'saved' ? (
            <span className="inline-flex items-center gap-1.5">
              <Check aria-hidden="true" className="size-4" />
              Saved
            </span>
          ) : null}
        </p>
      </div>
    </form>
  );
}
