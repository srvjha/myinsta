'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import type { ExperimentTag } from '@/lib/db/schema';
import { TAG_FIELDS } from '@/lib/metrics/enums';
import { useUnsavedGuard } from '@/lib/use-unsaved-guard';

export type TagDraft = Partial<Record<string, string | number | boolean | null>>;

/**
 * Dropdowns for every enum field, free text only where the brief calls for
 * it. `variable_changed` is required before a post can be marked analysed —
 * without it there is no independent variable to attribute anything to.
 */
export function TagEditor({
  mediaId,
  initial,
  onSaved,
  compact = false,
  autoFocusFirst = false,
}: {
  mediaId: string;
  initial: ExperimentTag | null;
  onSaved?: () => void;
  compact?: boolean;
  autoFocusFirst?: boolean;
}) {
  const [draft, setDraft] = useState<TagDraft>(() => ({
    topicCluster: initial?.topicCluster ?? '',
    pillar: initial?.pillar ?? '',
    topic: initial?.topic ?? '',
    hookType: initial?.hookType ?? '',
    framing: initial?.framing ?? '',
    format: initial?.format ?? '',
    seriesName: initial?.seriesName ?? '',
    seriesPart: initial?.seriesPart ?? '',
    ctaType: initial?.ctaType ?? '',
    languageMix: initial?.languageMix ?? '',
    hasOnScreenText: initial?.hasOnScreenText ?? false,
    firstFrameStyle: initial?.firstFrameStyle ?? '',
    audienceTarget: initial?.audienceTarget ?? '',
    hypothesis: initial?.hypothesis ?? '',
    variableChanged: initial?.variableChanged ?? '',
    notes: initial?.notes ?? '',
  }));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  // A half-tagged post exists only in this form until it is saved. The
  // snapshot is taken once, on mount, and never recomputed.
  const initialDraft = useRef(JSON.stringify(draft));
  useUnsavedGuard(!saved && JSON.stringify(draft) !== initialDraft.current);

  function set(key: string, value: string | boolean) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!String(draft.variableChanged ?? '').trim()) {
      setError('Name the one thing you changed versus the previous post. This field is the point.');
      document.getElementById('variableChanged')?.focus();
      return;
    }

    const res = await fetch('/api/tags', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mediaId, ...draft }),
    });

    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setError(body.error ?? 'Could not save. Check the connection and try again.');
      return;
    }

    setSaved(true);
    // Server-rendered lists (tag coverage, the queue) read tags too.
    startTransition(() => {
      onSaved?.();
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className={compact ? 'grid gap-3 sm:grid-cols-2' : 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3'}>
        {TAG_FIELDS.map((field, index) => (
          <Field key={field.key} id={field.key} label={field.label}>
            <Select
              id={field.key}
              name={field.key}
              value={String(draft[field.key] ?? '')}
              onChange={(e) => set(field.key, e.target.value)}
              // Single primary input, desktop-only queue — a focused dropdown
              // here is what makes 30-second tagging possible.
              autoFocus={autoFocusFirst && index === 0}
            >
              <option value="">— choose —</option>
              {field.options.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
          </Field>
        ))}

        <Field id="topic" label="Topic" hint="e.g. “DNS resolution”">
          <Input
            id="topic"
            name="topic"
            value={String(draft.topic ?? '')}
            onChange={(e) => set('topic', e.target.value)}
            autoComplete="off"
            placeholder="DNS resolution…"
          />
        </Field>

        <Field id="seriesName" label="Series Name" hint="Leave empty if standalone.">
          <Input
            id="seriesName"
            name="seriesName"
            value={String(draft.seriesName ?? '')}
            onChange={(e) => set('seriesName', e.target.value)}
            autoComplete="off"
            placeholder="How The Internet Works…"
          />
        </Field>

        <Field id="seriesPart" label="Series Part">
          <Input
            id="seriesPart"
            name="seriesPart"
            type="number"
            inputMode="numeric"
            min={1}
            value={String(draft.seriesPart ?? '')}
            onChange={(e) => set('seriesPart', e.target.value)}
            autoComplete="off"
            placeholder="3…"
          />
        </Field>

        <div className="flex items-center gap-2 pt-5">
          <input
            id="hasOnScreenText"
            name="hasOnScreenText"
            type="checkbox"
            checked={Boolean(draft.hasOnScreenText)}
            onChange={(e) => set('hasOnScreenText', e.target.checked)}
            className="size-4 accent-[var(--accent)]"
          />
          <label htmlFor="hasOnScreenText" className="cursor-pointer text-sm font-medium">
            Has On-Screen Text
          </label>
        </div>
      </div>

      <Field
        id="variableChanged"
        label="Variable Changed (Required)"
        hint="The ONE thing different from the previous post. Everything downstream depends on this."
        error={error}
      >
        <Input
          id="variableChanged"
          name="variableChanged"
          value={String(draft.variableChanged ?? '')}
          onChange={(e) => set('variableChanged', e.target.value)}
          autoComplete="off"
          required
          placeholder="Shortened to 28s, everything else held…"
        />
      </Field>

      <Field id="hypothesis" label="Hypothesis" hint="What this post was testing.">
        <Input
          id="hypothesis"
          name="hypothesis"
          value={String(draft.hypothesis ?? '')}
          onChange={(e) => set('hypothesis', e.target.value)}
          autoComplete="off"
          placeholder="Testing whether vs-framing lowers skip rate…"
        />
      </Field>

      <Field id="notes" label="Notes">
        <Textarea
          id="notes"
          name="notes"
          value={String(draft.notes ?? '')}
          onChange={(e) => set('notes', e.target.value)}
          placeholder="Anything worth remembering when this post shows up in a comparison…"
        />
      </Field>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
          {pending ? 'Saving…' : 'Save Tags'}
        </Button>
        <p aria-live="polite" className="text-sm text-[var(--good)]">
          {saved ? (
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Check aria-hidden="true" className="size-4" />
              Saved
            </span>
          ) : null}
        </p>
      </div>
    </form>
  );
}
