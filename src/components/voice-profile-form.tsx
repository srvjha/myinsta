'use client';

import { useMemo, useState } from 'react';
import { Check, Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import type { VoiceProfile } from '@/lib/ai/voice';
import { useUnsavedGuard } from '@/lib/use-unsaved-guard';

function LineList({
  id,
  label,
  hint,
  values,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  values: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <Field id={id} label={label} hint={hint}>
      <Textarea
        id={id}
        value={values.join('\n')}
        onChange={(e) => onChange(e.target.value.split('\n'))}
        className="min-h-32 font-mono text-xs"
        spellCheck={false}
        placeholder="One per line…"
      />
    </Field>
  );
}

/**
 * Voice preservation is a hard requirement. The creator's own register IS
 * the product; a model rewriting it into generic copy destroys the asset.
 */
export function VoiceProfileForm({ initial }: { initial: VoiceProfile }) {
  const [profile, setProfile] = useState<VoiceProfile>(initial);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  // Pasted verbatim scripts are the most expensive thing to retype here.
  const initialProfile = useMemo(() => JSON.stringify(initial), [initial]);
  useUnsavedGuard(status !== 'saved' && JSON.stringify(profile) !== initialProfile);

  function clean(values: string[]) {
    return values.map((v) => v.trim()).filter(Boolean);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('saving');
    setError(null);

    const payload: VoiceProfile = {
      examples: profile.examples.filter((e) => e.script.trim()),
      toneRules: clean(profile.toneRules),
      bannedPhrases: clean(profile.bannedPhrases),
      signaturePatterns: clean(profile.signaturePatterns),
    };

    const res = await fetch('/api/settings/voice', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setError(body.error ?? 'Could not save the voice profile.');
      setStatus('error');
      return;
    }
    setStatus('saved');
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <div>
          <h3 className="text-sm font-semibold">Few-Shot Examples</h3>
          <p className="mt-0.5 max-w-prose text-sm leading-relaxed text-[var(--fg-muted)]">
            Paste 5 to 8 of your best-performing past scripts, verbatim, including your slang and
            the analogies. Every generation loads these. With none saved, the model has nothing to
            imitate and will drift toward generic explainer copy.
          </p>
        </div>

        {profile.examples.length === 0 ? (
          <p className="text-sm text-[var(--warn)]">
            No examples saved yet — this is the single highest-value thing to fill in.
          </p>
        ) : null}

        {profile.examples.map((example, index) => (
          <div key={index} className="flex flex-col gap-2 rounded-lg border border-[var(--border)] p-3">
            <div className="flex items-end gap-2">
              <Field id={`example-title-${index}`} label="Title" className="flex-1">
                <Input
                  id={`example-title-${index}`}
                  value={example.title}
                  onChange={(e) =>
                    setProfile((prev) => ({
                      ...prev,
                      examples: prev.examples.map((ex, i) =>
                        i === index ? { ...ex, title: e.target.value } : ex,
                      ),
                    }))
                  }
                  autoComplete="off"
                  placeholder="How DNS Works…"
                />
              </Field>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove example ${index + 1}`}
                onClick={() =>
                  setProfile((prev) => ({
                    ...prev,
                    examples: prev.examples.filter((_, i) => i !== index),
                  }))
                }
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
            <Field id={`example-script-${index}`} label="Script, Verbatim">
              <Textarea
                id={`example-script-${index}`}
                value={example.script}
                onChange={(e) =>
                  setProfile((prev) => ({
                    ...prev,
                    examples: prev.examples.map((ex, i) =>
                      i === index ? { ...ex, script: e.target.value } : ex,
                    ),
                  }))
                }
                className="min-h-32"
                placeholder="Tumhe lagta hai DNS ek phone book hai…"
              />
            </Field>
          </div>
        ))}

        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() =>
            setProfile((prev) => ({
              ...prev,
              examples: [...prev.examples, { title: '', script: '' }],
            }))
          }
        >
          <Plus aria-hidden="true" />
          Add Example
        </Button>
      </div>

      <LineList
        id="toneRules"
        label="Tone Rules"
        hint="One per line. These go into every system prompt."
        values={profile.toneRules}
        onChange={(toneRules) => setProfile((prev) => ({ ...prev, toneRules }))}
      />

      <LineList
        id="signaturePatterns"
        label="Signature Patterns"
        hint="Structural habits worth preserving, one per line."
        values={profile.signaturePatterns}
        onChange={(signaturePatterns) => setProfile((prev) => ({ ...prev, signaturePatterns }))}
      />

      <LineList
        id="bannedPhrases"
        label="Banned Phrases"
        hint="One per line. Generated output is checked against this list and flagged if any slip through."
        values={profile.bannedPhrases}
        onChange={(bannedPhrases) => setProfile((prev) => ({ ...prev, bannedPhrases }))}
      />

      {error ? (
        <p aria-live="polite" className="text-sm font-medium text-[var(--bad)]">
          {error}
        </p>
      ) : null}

      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" disabled={status === 'saving'}>
          {status === 'saving' ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
          {status === 'saving' ? 'Saving…' : 'Save Voice Profile'}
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
