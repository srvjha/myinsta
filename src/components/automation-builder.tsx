'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  Rocket,
  Sparkles,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Toggle } from '@/components/ui/toggle';
import {
  EMPTY_DRAFT,
  MATCH_TYPES,
  TARGETS,
  TRIGGERS,
  type AutomationDraft,
  type MatchType,
  type TargetMode,
  type TriggerType,
} from '@/lib/automations/kinds';
import { DM_TEMPLATES } from '@/lib/automations/templates';
import { cn } from '@/lib/utils';

export type PostOption = { id: string; label: string; isReel: boolean };

/** Whether the rule runs, and whether it actually sends. */
export type AutomationStatus = { active: boolean; dryRun: boolean };

type SetField = <K extends keyof AutomationDraft>(key: K, value: AutomationDraft[K]) => void;

/* Instagram's limits for button templates. Mirrors TEMPLATE_TEXT_MAX and
 * BUTTON_TITLE_MAX in src/lib/ig/client.ts, which is server-side. */
const TEMPLATE_TEXT_MAX = 640;
const BUTTON_TITLE_MAX = 20;
const PLAIN_TEXT_MAX = 900;
const LINK_BUTTON_TITLE = 'Open link';
const DEFAULT_BUTTON = 'Send me the link';

const STEPS = [
  {
    id: 'trigger',
    label: 'Trigger',
    title: 'What starts this automation',
    blurb: 'Choose the event and, for comments, which posts to watch.',
  },
  {
    id: 'keywords',
    label: 'Keywords',
    title: 'Which words to listen for',
    blurb: 'The automation runs only when a message or comment matches.',
  },
  {
    id: 'opening',
    label: 'Opening DM',
    title: 'Opening message and button',
    blurb: 'The first message they receive, with a button that asks for the link.',
  },
  {
    id: 'link',
    label: 'Link message',
    title: 'The message with your link',
    blurb: 'What you promised. Sent with an “Open link” button.',
  },
  {
    id: 'extras',
    label: 'Extras',
    title: 'Public reply, follower check and limits',
    blurb: 'Optional settings that shape how the automation behaves.',
  },
  {
    id: 'review',
    label: 'Review',
    title: 'Review and launch',
    blurb: 'Check everything, name it, and choose how it starts.',
  },
] as const;

type StepId = (typeof STEPS)[number]['id'];

const MATCH_OPTIONS: Record<MatchType, { label: string; blurb: string }> = {
  contains: {
    label: 'Contains a keyword',
    blurb: 'Runs when the text includes any keyword.',
  },
  exact: {
    label: 'Exact match',
    blurb: 'Runs only when the whole text is a keyword.',
  },
  any: {
    label: 'Any message',
    blurb: 'Runs on every comment or message, no keyword needed.',
  },
};

type StatusChoice = 'test' | 'live' | 'off';

const STATUS_OPTIONS: { id: StatusChoice; label: string; blurb: string }[] = [
  {
    id: 'test',
    label: 'Test mode',
    blurb: 'Watches and logs who it would message. Nothing is sent. Recommended to start.',
  },
  {
    id: 'live',
    label: 'Live',
    blurb: 'Sends real messages as soon as someone matches.',
  },
  {
    id: 'off',
    label: 'Paused',
    blurb: 'Saved but not running. Turn it on later from the list.',
  },
];

function statusChoiceFrom(status?: AutomationStatus): StatusChoice {
  if (!status) return 'test';
  if (!status.active) return 'off';
  return status.dryRun ? 'test' : 'live';
}

function statusFromChoice(choice: StatusChoice): AutomationStatus {
  if (choice === 'live') return { active: true, dryRun: false };
  if (choice === 'off') return { active: false, dryRun: true };
  return { active: true, dryRun: true };
}

function isValidUrl(value: string) {
  return /^https?:\/\/\S+\.\S+/i.test(value.trim());
}

/** The first problem on a step, or null when it is ready to move on. */
function validateStep(step: StepId, draft: AutomationDraft): string | null {
  switch (step) {
    case 'trigger':
      if (draft.triggerType === 'comment' && draft.targetMode === 'specific' && draft.mediaIds.length === 0) {
        return 'Select at least one post, or choose a different option above.';
      }
      return null;
    case 'keywords':
      if (draft.matchType !== 'any' && draft.keywords.length === 0) {
        return 'Add at least one keyword, or choose “Any message”.';
      }
      return null;
    case 'opening':
      if (!draft.openingEnabled) return null;
      if (!draft.openingText.trim()) return 'Write the opening message.';
      if (draft.openingText.length > TEMPLATE_TEXT_MAX)
        return `The opening message must be ${TEMPLATE_TEXT_MAX} characters or fewer.`;
      if (!draft.openingButton.trim()) return 'Give the button a label.';
      return null;
    case 'link':
      if (!draft.dmText.trim()) return 'Write the message that goes with your link.';
      if (draft.dmText.length > TEMPLATE_TEXT_MAX)
        return `The message must be ${TEMPLATE_TEXT_MAX} characters or fewer.`;
      if (draft.dmVariants.some((v) => v.length > TEMPLATE_TEXT_MAX))
        return `Each alternative must be ${TEMPLATE_TEXT_MAX} characters or fewer.`;
      if (draft.link.trim() && !isValidUrl(draft.link)) return 'Enter a full link starting with https://';
      return null;
    case 'extras':
      if (draft.requireFollow && !draft.followPrompt.trim())
        return 'Write the message for people who do not follow you yet.';
      if (draft.followUpEnabled && !draft.followUpText.trim()) return 'Write the follow-up message.';
      if (!(draft.dailyCap >= 1 && draft.dailyCap <= 500)) return 'Set a daily limit between 1 and 500.';
      return null;
    case 'review':
      if (!draft.name.trim()) return 'Give this automation a name.';
      return null;
  }
}

/**
 * Builds one automation as a step-by-step wizard: one step on screen at a
 * time, Back and Next underneath, and a live preview of the conversation the
 * other person will see beside it.
 */
export function AutomationBuilder({
  posts,
  handle,
  initial,
  automationId,
  status,
}: {
  posts: PostOption[];
  handle: string;
  initial?: AutomationDraft;
  automationId?: number;
  status?: AutomationStatus;
}) {
  const router = useRouter();
  const editing = automationId !== undefined;
  const [draft, setDraft] = useState<AutomationDraft>(initial ?? EMPTY_DRAFT);
  const [current, setCurrent] = useState(0);
  // Furthest step reached. Editing an existing rule unlocks every step.
  const [reached, setReached] = useState(editing ? STEPS.length - 1 : 0);
  const [stepError, setStepError] = useState<string | null>(null);
  const [keywordInput, setKeywordInput] = useState('');
  const [statusChoice, setStatusChoice] = useState<StatusChoice>(statusChoiceFrom(status));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const set: SetField = (key, value) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setStepError(null);
  };

  const step = STEPS[current];
  const isLast = current === STEPS.length - 1;

  /** Commits a keyword still sitting in the input, so Next does not lose it. */
  function flushKeyword(d: AutomationDraft): AutomationDraft {
    const value = keywordInput.trim().replace(/,+$/, '').trim();
    if (!value || d.keywords.some((k) => k.toLowerCase() === value.toLowerCase())) {
      if (value) setKeywordInput('');
      return d;
    }
    setKeywordInput('');
    return { ...d, keywords: [...d.keywords, value].slice(0, 10) };
  }

  function addKeyword() {
    setDraft((prev) => flushKeyword(prev));
    setStepError(null);
  }

  function goTo(target: number) {
    if (target === current) return;
    if (target < current) {
      setStepError(null);
      setCurrent(target);
      scrollTop();
      return;
    }
    // Moving forward: every step in between has to be valid.
    const d = step.id === 'keywords' ? flushKeyword(draft) : draft;
    if (d !== draft) setDraft(d);
    for (let i = current; i < target; i++) {
      const problem = validateStep(STEPS[i].id, d);
      if (problem) {
        setCurrent(i);
        setStepError(problem);
        return;
      }
    }
    setStepError(null);
    setCurrent(target);
    setReached((r) => Math.max(r, target));
    scrollTop();
  }

  function scrollTop() {
    if (typeof window === 'undefined') return;
    requestAnimationFrame(() =>
      document.getElementById('automation-wizard')?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
    );
  }

  function applyTemplate(id: string) {
    const template = DM_TEMPLATES.find((t) => t.id === id);
    if (!template) return;
    setDraft((prev) => ({
      ...prev,
      name: prev.name.trim() || template.name,
      keywords: [template.keyword],
      matchType: prev.matchType === 'any' ? 'contains' : prev.matchType,
      dmText: template.dmText,
      publicReply: template.publicReply,
    }));
    setStepError(null);
  }

  async function save() {
    for (let i = 0; i < STEPS.length; i++) {
      const problem = validateStep(STEPS[i].id, draft);
      if (problem) {
        setCurrent(i);
        setStepError(problem);
        if (STEPS[i].id === 'review')
          requestAnimationFrame(() => document.getElementById('automationName')?.focus());
        return;
      }
    }
    setSaving(true);
    setSaveError(null);

    // Status travels with the draft in one request, so a failed save can be
    // retried without leaving a duplicate rule behind.
    const wanted = statusFromChoice(statusChoice);
    try {
      const res = await fetch('/api/automations', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(editing ? { ...draft, ...wanted, id: automationId } : { ...draft, ...wanted }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };

      if (!res.ok) {
        setSaveError(body.error ?? 'The automation could not be saved. Please try again.');
        return;
      }

      // An edit returns to that rule's report; a new rule to the list.
      router.push(editing ? `/automations/${automationId}` : '/automations');
      router.refresh();
    } catch {
      setSaveError('Could not reach the server. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  const saveLabel = editing
    ? 'Save changes'
    : statusChoice === 'live'
      ? 'Save and go live'
      : statusChoice === 'test'
        ? 'Save in test mode'
        : 'Save paused';

  return (
    <div id="automation-wizard" className="mx-auto flex w-full max-w-6xl scroll-mt-4 flex-col gap-5">
      <div className="flex flex-col gap-1">
        <Link
          href="/automations"
          className="inline-flex w-fit items-center gap-1.5 text-sm text-[var(--fg-muted)] hover:text-[var(--fg)]"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          All automations
        </Link>
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
          {editing ? draft.name.trim() || 'Edit automation' : 'New automation'}
        </h1>
      </div>

      <Stepper current={current} reached={reached} draft={draft} onSelect={goTo} />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section
          aria-labelledby="wizard-step-title"
          className="flex min-w-0 flex-col rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-raised)] shadow-[var(--shadow-card)]"
        >
          <header className="border-b border-[var(--border)] px-4 py-4 sm:px-6">
            <p className="text-xs font-semibold text-[var(--fg-subtle)]">
              Step {current + 1} of {STEPS.length}
            </p>
            <h2 id="wizard-step-title" className="mt-0.5 text-lg font-bold tracking-tight">
              {step.title}
            </h2>
            <p className="mt-0.5 text-sm text-[var(--fg-muted)]">{step.blurb}</p>
          </header>

          <div className="flex flex-col gap-6 px-4 py-5 sm:px-6">
            {step.id === 'trigger' ? (
              <TriggerStep draft={draft} set={set} posts={posts} applyTemplate={applyTemplate} />
            ) : null}
            {step.id === 'keywords' ? (
              <KeywordsStep
                draft={draft}
                set={set}
                keywordInput={keywordInput}
                setKeywordInput={setKeywordInput}
                addKeyword={addKeyword}
              />
            ) : null}
            {step.id === 'opening' ? <OpeningStep draft={draft} set={set} /> : null}
            {step.id === 'link' ? <LinkStep draft={draft} set={set} /> : null}
            {step.id === 'extras' ? <ExtrasStep draft={draft} set={set} /> : null}
            {step.id === 'review' ? (
              <ReviewStep
                draft={draft}
                set={set}
                posts={posts}
                statusChoice={statusChoice}
                setStatusChoice={setStatusChoice}
                onEdit={goTo}
              />
            ) : null}

            {stepError ? (
              <p
                role="alert"
                className="rounded-lg bg-[var(--bad-soft)] px-3 py-2 text-sm font-medium text-[var(--bad)]"
              >
                {stepError}
              </p>
            ) : null}
            {saveError ? (
              <p
                role="alert"
                className="rounded-lg bg-[var(--bad-soft)] px-3 py-2 text-sm font-medium text-[var(--bad)]"
              >
                {saveError}
              </p>
            ) : null}
          </div>

          <footer className="flex items-center justify-between gap-3 border-t border-[var(--border)] px-4 py-3 sm:px-6">
            {current > 0 ? (
              <Button variant="ghost" onClick={() => goTo(current - 1)}>
                <ArrowLeft aria-hidden="true" />
                Back
              </Button>
            ) : (
              <Button variant="ghost" asChild>
                <Link href="/automations">Cancel</Link>
              </Button>
            )}
            {isLast ? (
              <Button variant="primary" onClick={save} disabled={saving}>
                {saving ? (
                  <Loader2 aria-hidden="true" className="animate-spin" />
                ) : (
                  <Rocket aria-hidden="true" />
                )}
                {saveLabel}
              </Button>
            ) : (
              <Button variant="primary" onClick={() => goTo(current + 1)}>
                Next
                <ArrowRight aria-hidden="true" />
              </Button>
            )}
          </footer>
        </section>

        <aside className="min-w-0 lg:sticky lg:top-4">
          <ConversationPreview draft={draft} handle={handle} focus={step.id} />
        </aside>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Step indicator
 * ------------------------------------------------------------------ */

function Stepper({
  current,
  reached,
  draft,
  onSelect,
}: {
  current: number;
  reached: number;
  draft: AutomationDraft;
  onSelect: (index: number) => void;
}) {
  return (
    <nav aria-label="Automation steps">
      <ol className="flex items-center gap-1 sm:gap-2">
        {STEPS.map((s, index) => {
          const isCurrent = index === current;
          const reachable = index <= reached;
          const visited = index < reached || (index === reached && reached === STEPS.length - 1);
          const complete = !isCurrent && visited && validateStep(s.id, draft) === null;
          return (
            <li key={s.id} className="flex min-w-0 flex-1 items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={() => onSelect(index)}
                disabled={!reachable}
                aria-current={isCurrent ? 'step' : undefined}
                aria-label={`Step ${index + 1}: ${s.label}${complete ? ' (complete)' : ''}`}
                className={cn(
                  'group flex min-w-0 items-center gap-2 rounded-lg p-1 text-left transition-colors duration-150',
                  'focus-visible:outline-2 focus-visible:outline-[var(--accent)]',
                  reachable && !isCurrent && 'hover:bg-[var(--bg-sunken)]',
                  !reachable && 'cursor-not-allowed',
                )}
              >
                <span
                  className={cn(
                    'flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-colors duration-150',
                    isCurrent
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                      : complete
                        ? 'border-[var(--accent)] bg-[var(--bg-raised)] text-[var(--fg)]'
                        : reachable
                          ? 'border-[var(--border-strong)] bg-[var(--bg-raised)] text-[var(--fg-muted)]'
                          : 'border-[var(--border)] bg-[var(--bg-sunken)] text-[var(--fg-subtle)]',
                  )}
                >
                  {complete ? <Check aria-hidden="true" className="size-3.5" /> : index + 1}
                </span>
                <span
                  className={cn(
                    'hidden truncate text-sm md:block',
                    isCurrent
                      ? 'font-semibold text-[var(--fg)]'
                      : reachable
                        ? 'text-[var(--fg-muted)]'
                        : 'text-[var(--fg-subtle)]',
                  )}
                >
                  {s.label}
                </span>
              </button>
              {index < STEPS.length - 1 ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    'h-px min-w-2 flex-1',
                    index < reached ? 'bg-[var(--accent)]' : 'bg-[var(--border)]',
                  )}
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/* ------------------------------------------------------------------ *
 * Shared pieces
 * ------------------------------------------------------------------ */

/** A labelled group inside a step. */
function Section({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  hint?: React.ReactNode;
  action?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[var(--fg)]">{title}</h3>
          {hint ? <p className="mt-0.5 text-sm leading-relaxed text-[var(--fg-muted)]">{hint}</p> : null}
        </div>
        {action ? <div className="shrink-0 pt-0.5">{action}</div> : null}
      </div>
      {children}
    </div>
  );
}

function Divider() {
  return <hr className="border-[var(--border)]" />;
}

/** A selectable option card. */
function Choice({
  selected,
  title,
  blurb,
  note,
  onClick,
}: {
  selected: boolean;
  title: string;
  blurb: string;
  note?: string | null;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        'flex w-full items-start gap-3 rounded-lg border px-3 py-3 text-left transition-colors duration-150',
        'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]',
        selected
          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
          : 'border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-sunken)]',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-2',
          selected ? 'border-[var(--accent)]' : 'border-[var(--border-strong)]',
        )}
      >
        {selected ? <span className="size-1.5 rounded-full bg-[var(--accent)]" /> : null}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-[var(--fg-muted)]">{blurb}</span>
        {note ? <span className="mt-1 block text-xs text-[var(--fg-subtle)]">Needs {note}.</span> : null}
      </span>
    </button>
  );
}

/** Character counter for a limited field. */
function Counter({ value, max }: { value: string; max: number }) {
  const over = value.length > max;
  return (
    <span
      className={cn('tnum text-xs', over ? 'font-semibold text-[var(--bad)]' : 'text-[var(--fg-subtle)]')}
    >
      {value.length}/{max}
    </span>
  );
}

/** A field label row with a counter on the right. */
function CountedField({
  id,
  label,
  value,
  max,
  hint,
  children,
}: {
  id: string;
  label: string;
  value: string;
  max: number;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label
          htmlFor={id}
          className="cursor-pointer text-xs font-semibold tracking-wide text-[var(--fg-muted)] uppercase"
        >
          {label}
        </label>
        <Counter value={value} max={max} />
      </div>
      {children}
      {hint ? <p className="text-xs text-[var(--fg-subtle)]">{hint}</p> : null}
    </div>
  );
}

function Pills<T extends string | number>({
  options,
  value,
  onChange,
  format,
  label,
}: {
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  format: (value: T) => string;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((option) => (
        <button
          key={String(option)}
          type="button"
          role="radio"
          aria-checked={value === option}
          onClick={() => onChange(option)}
          className={cn(
            'rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors duration-150',
            'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]',
            value === option
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
              : 'border-[var(--border-strong)] text-[var(--fg-muted)] hover:bg-[var(--bg-sunken)]',
          )}
        >
          {format(option)}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Step 1: trigger and posts
 * ------------------------------------------------------------------ */

function TriggerStep({
  draft,
  set,
  posts,
  applyTemplate,
}: {
  draft: AutomationDraft;
  set: SetField;
  posts: PostOption[];
  applyTemplate: (id: string) => void;
}) {
  return (
    <>
      <Section
        title="Start from a template"
        hint="Fills in the keyword, the message and the public reply. You can change everything afterwards."
      >
        <div className="flex flex-wrap gap-2">
          {DM_TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              title={template.purpose}
              onClick={() => applyTemplate(template.id)}
              className={cn(
                'flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] px-2.5 py-1.5',
                'text-xs font-semibold transition-colors duration-150 hover:bg-[var(--bg-sunken)]',
              )}
            >
              <Sparkles aria-hidden="true" className="size-3.5 text-[var(--fg-subtle)]" />
              {template.name}
            </button>
          ))}
        </div>
      </Section>

      <Divider />

      <Section title="Trigger">
        <div role="radiogroup" aria-label="Trigger" className="grid gap-2 sm:grid-cols-2">
          {TRIGGERS.map((option) => (
            <Choice
              key={option.id}
              selected={draft.triggerType === option.id}
              title={option.label}
              blurb={option.blurb}
              note={option.requires}
              onClick={() => set('triggerType', option.id as TriggerType)}
            />
          ))}
        </div>
      </Section>

      {draft.triggerType === 'comment' ? (
        <>
          <Divider />
          <Section title="Which posts" hint="Only comments on these posts can start the automation.">
            <div role="radiogroup" aria-label="Which posts" className="grid gap-2 sm:grid-cols-3">
              {TARGETS.map((option) => (
                <Choice
                  key={option.id}
                  selected={draft.targetMode === option.id}
                  title={option.label}
                  blurb={option.blurb}
                  onClick={() => set('targetMode', option.id as TargetMode)}
                />
              ))}
            </div>
            {draft.targetMode === 'specific' ? <PostPicker draft={draft} set={set} posts={posts} /> : null}
          </Section>
        </>
      ) : null}
    </>
  );
}

function PostPicker({ draft, set, posts }: { draft: AutomationDraft; set: SetField; posts: PostOption[] }) {
  const [showAll, setShowAll] = useState(false);
  const count = draft.mediaIds.length;

  // Posts selected when the picker opened come first; otherwise newest first.
  // The order is fixed while picking so nothing moves under the pointer; the
  // strip above the grid shows new selections straight away.
  const [pinned] = useState(() => new Set(draft.mediaIds));
  const sorted = useMemo(
    () => [...posts.filter((p) => pinned.has(p.id)), ...posts.filter((p) => !pinned.has(p.id))],
    [posts, pinned],
  );
  const selected = draft.mediaIds
    .map((id) => posts.find((p) => p.id === id))
    .filter((p): p is PostOption => Boolean(p));
  const limit = Math.max(9, pinned.size);
  const visible = showAll ? sorted : sorted.slice(0, limit);

  if (posts.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-[var(--border-strong)] px-3 py-4 text-sm text-[var(--fg-muted)]">
        No posts found yet. Sync your posts first, or choose another option.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold" aria-live="polite">
          {count === 0 ? 'No posts selected' : `${count} post${count === 1 ? '' : 's'} selected`}
        </p>
        {count > 0 ? (
          <Button variant="ghost" size="sm" onClick={() => set('mediaIds', [])}>
            Clear selection
          </Button>
        ) : null}
      </div>
      {selected.length > 0 ? (
        <ul aria-label="Selected posts" className="flex flex-wrap gap-2">
          {selected.map((post) => (
            <li
              key={post.id}
              className="flex max-w-full items-center gap-2 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] py-1 pr-1 pl-1"
            >
              <img
                src={`/api/media/${post.id}/thumb`}
                alt=""
                className="size-7 shrink-0 rounded bg-[var(--bg-sunken)] object-cover"
              />
              <span className="max-w-48 truncate text-xs font-medium">{post.label}</span>
              <button
                type="button"
                aria-label={`Remove ${post.label}`}
                onClick={() =>
                  set(
                    'mediaIds',
                    draft.mediaIds.filter((id) => id !== post.id),
                  )
                }
                className="rounded p-1 text-[var(--fg-subtle)] hover:text-[var(--bad)]"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map((post) => {
          const picked = draft.mediaIds.includes(post.id);
          return (
            <li key={post.id}>
              <button
                type="button"
                aria-pressed={picked}
                title={post.label}
                onClick={() =>
                  set(
                    'mediaIds',
                    picked ? draft.mediaIds.filter((id) => id !== post.id) : [...draft.mediaIds, post.id],
                  )
                }
                className={cn(
                  'relative flex w-full items-center gap-3 rounded-lg border p-2 text-left transition-colors duration-150',
                  'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]',
                  picked
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]'
                    : 'border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-sunken)]',
                )}
              >
                <span className="relative shrink-0">
                  <img
                    src={`/api/media/${post.id}/thumb`}
                    alt=""
                    loading="lazy"
                    className="size-12 rounded-md bg-[var(--bg-sunken)] object-cover"
                  />
                  {picked ? (
                    <span className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border-2 border-[var(--bg-raised)] bg-[var(--accent)] text-[var(--accent-fg)]">
                      <Check aria-hidden="true" className="size-3" />
                    </span>
                  ) : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-xs leading-snug">{post.label}</span>
                  <span className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--fg-subtle)]">
                    {post.isReel ? 'Reel' : 'Post'}
                    {picked ? (
                      <span className="rounded bg-[var(--accent)] px-1.5 py-px font-semibold text-[var(--accent-fg)]">
                        Selected
                      </span>
                    ) : null}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {sorted.length > visible.length || showAll ? (
        <Button variant="secondary" size="sm" className="self-start" onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show fewer' : `Show all ${posts.length} posts`}
        </Button>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Step 2: keywords
 * ------------------------------------------------------------------ */

function KeywordsStep({
  draft,
  set,
  keywordInput,
  setKeywordInput,
  addKeyword,
}: {
  draft: AutomationDraft;
  set: SetField;
  keywordInput: string;
  setKeywordInput: (value: string) => void;
  addKeyword: () => void;
}) {
  return (
    <>
      <Section title="Match type">
        <div role="radiogroup" aria-label="Match type" className="grid gap-2 sm:grid-cols-3">
          {MATCH_TYPES.map((option) => (
            <Choice
              key={option}
              selected={draft.matchType === option}
              title={MATCH_OPTIONS[option].label}
              blurb={MATCH_OPTIONS[option].blurb}
              onClick={() => set('matchType', option as MatchType)}
            />
          ))}
        </div>
      </Section>

      <Divider />

      {draft.matchType === 'any' ? (
        <p className="rounded-lg border border-[var(--warn)] bg-[var(--warn-soft)] px-3 py-2.5 text-sm leading-relaxed">
          Every comment or message will receive a reply, whatever it says. Keep the daily limit low.
        </p>
      ) : (
        <Section
          title="Keywords"
          hint="Press Enter or comma after each keyword. Up to 10. Matching ignores case, so “Link” also matches “link” and “LINK”."
        >
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-raised)] px-2 py-1.5 focus-within:border-[var(--accent)]">
            {draft.keywords.map((keyword) => (
              <span
                key={keyword}
                className="inline-flex items-center gap-1 rounded-md bg-[var(--flat-soft)] py-1 pr-1 pl-2.5 text-sm font-semibold"
              >
                {keyword}
                <button
                  type="button"
                  aria-label={`Remove ${keyword}`}
                  onClick={() =>
                    set(
                      'keywords',
                      draft.keywords.filter((k) => k !== keyword),
                    )
                  }
                  className="rounded p-0.5 text-[var(--fg-subtle)] hover:text-[var(--bad)]"
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              </span>
            ))}
            <input
              value={keywordInput}
              onChange={(e) => setKeywordInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addKeyword();
                } else if (e.key === 'Backspace' && !keywordInput && draft.keywords.length > 0) {
                  set('keywords', draft.keywords.slice(0, -1));
                }
              }}
              onBlur={addKeyword}
              aria-label="Add a keyword"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={40}
              disabled={draft.keywords.length >= 10}
              placeholder={draft.keywords.length ? 'Add another keyword' : 'For example: LINK'}
              className="min-w-0 flex-1 basis-32 border-0 bg-transparent py-1 text-sm focus:outline-none"
            />
            <Button variant="ghost" size="sm" onClick={addKeyword} disabled={!keywordInput.trim()}>
              <Plus aria-hidden="true" />
              Add
            </Button>
          </div>
          <p className="text-xs leading-relaxed text-[var(--fg-subtle)]">
            Ask for a single keyword in your caption. Use extra keywords for common misspellings rather than
            for different requests.
          </p>
        </Section>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ *
 * Step 3: opening message
 * ------------------------------------------------------------------ */

function OpeningStep({ draft, set }: { draft: AutomationDraft; set: SetField }) {
  return (
    <Section
      title="Send a button before the link"
      hint="The link is sent after they tap the button. The tap confirms they want it and moves your conversation out of their message requests."
      action={
        <Toggle
          checked={draft.openingEnabled}
          onChange={(next) => set('openingEnabled', next)}
          label="Send a button before the link"
        />
      }
    >
      {draft.openingEnabled ? (
        <div className="flex flex-col gap-4">
          <CountedField
            id="openingText"
            label="Opening message"
            value={draft.openingText}
            max={TEMPLATE_TEXT_MAX}
          >
            <Textarea
              id="openingText"
              value={draft.openingText}
              onChange={(e) => set('openingText', e.target.value)}
              maxLength={TEMPLATE_TEXT_MAX}
              className="min-h-28"
              placeholder="Thanks for your comment. Tap the button below and I will send you the link."
            />
          </CountedField>
          <div className="sm:max-w-xs">
            <CountedField
              id="openingButton"
              label="Button label"
              value={draft.openingButton}
              max={BUTTON_TITLE_MAX}
              hint="Shown inside the message. Instagram allows up to 20 characters."
            >
              <Input
                id="openingButton"
                value={draft.openingButton}
                onChange={(e) => set('openingButton', e.target.value.slice(0, BUTTON_TITLE_MAX))}
                maxLength={BUTTON_TITLE_MAX}
                autoComplete="off"
                placeholder={DEFAULT_BUTTON}
              />
            </CountedField>
          </div>
        </div>
      ) : (
        <p className="rounded-lg bg-[var(--bg-sunken)] px-3 py-2.5 text-sm leading-relaxed text-[var(--fg-muted)]">
          The link message is sent straight away. This is faster, but more messages stay unread in message
          requests.
        </p>
      )}
    </Section>
  );
}

/* ------------------------------------------------------------------ *
 * Step 4: link message
 * ------------------------------------------------------------------ */

function LinkStep({ draft, set }: { draft: AutomationDraft; set: SetField }) {
  const linkInvalid = draft.link.trim().length > 0 && !isValidUrl(draft.link);
  return (
    <>
      <CountedField id="dmText" label="Message" value={draft.dmText} max={TEMPLATE_TEXT_MAX}>
        <Textarea
          id="dmText"
          value={draft.dmText}
          onChange={(e) => set('dmText', e.target.value)}
          maxLength={TEMPLATE_TEXT_MAX}
          className="min-h-28"
          placeholder="Here is the guide I mentioned in the video. Let me know if you have any questions."
        />
      </CountedField>

      <Field
        id="link"
        label="Link"
        hint={`Optional. Opens from an “${LINK_BUTTON_TITLE}” button inside the message.`}
        error={linkInvalid ? 'Enter a full link starting with https://' : null}
      >
        <Input
          id="link"
          value={draft.link}
          onChange={(e) => set('link', e.target.value)}
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://example.com/guide"
        />
      </Field>

      <Divider />

      <Section
        title={`Alternative wordings (${draft.dmVariants.length}/5)`}
        hint="Optional. Each person receives one version, in rotation. Varying the wording helps avoid spam filters."
      >
        {draft.dmVariants.map((variant, index) => (
          <div key={index} className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <CountedField
                id={`variant-${index}`}
                label={`Alternative ${index + 1}`}
                value={variant}
                max={TEMPLATE_TEXT_MAX}
              >
                <Textarea
                  id={`variant-${index}`}
                  value={variant}
                  onChange={(e) =>
                    set(
                      'dmVariants',
                      draft.dmVariants.map((v, i) => (i === index ? e.target.value : v)),
                    )
                  }
                  maxLength={TEMPLATE_TEXT_MAX}
                  className="min-h-20"
                />
              </CountedField>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="mt-6"
              aria-label={`Remove alternative ${index + 1}`}
              onClick={() =>
                set(
                  'dmVariants',
                  draft.dmVariants.filter((_, i) => i !== index),
                )
              }
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        ))}
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          disabled={draft.dmVariants.length >= 5}
          onClick={() => set('dmVariants', [...draft.dmVariants, ''])}
        >
          <Plus aria-hidden="true" />
          Add an alternative
        </Button>
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ *
 * Step 5: extras
 * ------------------------------------------------------------------ */

const DELAYS = [1, 6, 12, 24, 48] as const;
const CAPS = [10, 25, 50, 100, 200] as const;

function ExtrasStep({ draft, set }: { draft: AutomationDraft; set: SetField }) {
  const isComment = draft.triggerType === 'comment';
  // Raw text while typing; clamping per keystroke turns "200" into 1 → 12 → 120.
  const [capText, setCapText] = useState<string | null>(null);
  return (
    <>
      {isComment ? (
        <>
          <Section
            title="Public reply"
            hint="Posted under their comment so others can see the automation works. Leave empty to skip."
          >
            <div className="flex flex-col gap-1.5">
              <Input
                value={draft.publicReply}
                onChange={(e) => set('publicReply', e.target.value)}
                maxLength={200}
                aria-label="Public reply"
                autoComplete="off"
                placeholder="Sent. Please check your messages."
              />
              <span className="self-end">
                <Counter value={draft.publicReply} max={200} />
              </span>
            </div>
          </Section>
          <Divider />
        </>
      ) : null}

      <Section
        title="Followers only"
        hint="Checks with Instagram whether they follow you. People who do not follow receive the message below instead of the link."
        action={
          <Toggle
            checked={draft.requireFollow}
            onChange={(next) => set('requireFollow', next)}
            label="Followers only"
          />
        }
      >
        {draft.requireFollow ? (
          <>
            {isComment && !draft.openingEnabled ? (
              <p className="rounded-lg border border-[var(--warn)] bg-[var(--warn-soft)] px-3 py-2 text-xs leading-relaxed">
                For comment triggers, the check runs when they tap the button. Turn on “Send a button before
                the link” in step 3 for this to apply.
              </p>
            ) : null}
            <CountedField
              id="followPrompt"
              label="Message for non-followers"
              value={draft.followPrompt}
              max={PLAIN_TEXT_MAX}
            >
              <Textarea
                id="followPrompt"
                value={draft.followPrompt}
                onChange={(e) => set('followPrompt', e.target.value)}
                maxLength={PLAIN_TEXT_MAX}
                className="min-h-20"
                placeholder="Please follow the account first, then tap the button again to get the link."
              />
            </CountedField>
          </>
        ) : null}
      </Section>

      <Divider />

      <Section
        title="Follow-up message"
        hint="Sends one more message if they have not replied after the delay you choose."
        action={
          <Toggle
            checked={draft.followUpEnabled}
            onChange={(next) => set('followUpEnabled', next)}
            label="Follow-up message"
          />
        }
      >
        {draft.followUpEnabled ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold tracking-wide text-[var(--fg-muted)] uppercase">
                Send after
              </span>
              <Pills
                label="Send after"
                options={DELAYS}
                value={draft.followUpHours as (typeof DELAYS)[number]}
                onChange={(hours) => set('followUpHours', hours)}
                format={(hours) => (hours === 1 ? '1 hour' : `${hours} hours`)}
              />
            </div>
            {draft.followUpHours > 24 ? (
              <p className="rounded-lg border border-[var(--warn)] bg-[var(--warn-soft)] px-3 py-2 text-xs leading-relaxed">
                Instagram only allows messages within 24 hours of the person’s last message, so a follow-up
                after 48 hours will usually be rejected.
              </p>
            ) : null}
            <CountedField
              id="followUpText"
              label="Follow-up message"
              value={draft.followUpText}
              max={PLAIN_TEXT_MAX}
            >
              <Textarea
                id="followUpText"
                value={draft.followUpText}
                onChange={(e) => set('followUpText', e.target.value)}
                maxLength={PLAIN_TEXT_MAX}
                className="min-h-20"
                placeholder="Did you get a chance to open the link? Reply here if you have any questions."
              />
            </CountedField>
          </div>
        ) : null}
      </Section>

      <Divider />

      <Section
        title="Daily limit"
        hint="The most people this automation will message per day (UTC). Protects your account if something goes wrong."
      >
        <div className="flex flex-wrap items-center gap-2">
          <Pills
            label="Daily limit"
            options={CAPS}
            value={draft.dailyCap as (typeof CAPS)[number]}
            onChange={(cap) => set('dailyCap', cap)}
            format={(cap) => String(cap)}
          />
          <label className="flex items-center gap-2 text-xs text-[var(--fg-muted)]">
            Custom
            <Input
              type="number"
              min={1}
              max={500}
              value={capText ?? draft.dailyCap}
              onChange={(e) => setCapText(e.target.value)}
              onBlur={() => {
                if (capText === null) return;
                const n = Math.round(Number(capText));
                if (capText.trim() !== '' && Number.isFinite(n)) set('dailyCap', Math.max(1, Math.min(500, n)));
                setCapText(null);
              }}
              aria-label="Custom daily limit"
              className="w-24"
            />
          </label>
        </div>
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ *
 * Step 6: review
 * ------------------------------------------------------------------ */

function ReviewStep({
  draft,
  set,
  posts,
  statusChoice,
  setStatusChoice,
  onEdit,
}: {
  draft: AutomationDraft;
  set: SetField;
  posts: PostOption[];
  statusChoice: StatusChoice;
  setStatusChoice: (choice: StatusChoice) => void;
  onEdit: (index: number) => void;
}) {
  const isComment = draft.triggerType === 'comment';
  const trigger = TRIGGERS.find((t) => t.id === draft.triggerType)?.label ?? draft.triggerType;
  const postNames = draft.mediaIds
    .map((id) => posts.find((p) => p.id === id)?.label)
    .filter(Boolean)
    .join(', ');
  const target =
    draft.targetMode === 'specific'
      ? `${draft.mediaIds.length} selected post${draft.mediaIds.length === 1 ? '' : 's'}${postNames ? `: ${postNames}` : ''}`
      : (TARGETS.find((t) => t.id === draft.targetMode)?.label ?? '');
  const variants = draft.dmVariants.filter((v) => v.trim()).length;

  const rows: { step: number; label: string; value: React.ReactNode }[] = [
    {
      step: 0,
      label: 'Trigger',
      value: isComment ? `${trigger} · ${target}` : trigger,
    },
    {
      step: 1,
      label: 'Keywords',
      value:
        draft.matchType === 'any'
          ? 'Any message'
          : `${MATCH_OPTIONS[draft.matchType].label}: ${draft.keywords.join(', ') || 'none'}`,
    },
    {
      step: 2,
      label: 'Opening DM',
      value: draft.openingEnabled
        ? `Button: “${draft.openingButton.trim() || DEFAULT_BUTTON}”`
        : 'Off. The link is sent straight away.',
    },
    {
      step: 3,
      label: 'Link message',
      value: (
        <>
          {draft.link.trim() ? <span className="break-all">{draft.link.trim()}</span> : 'No link'}
          {variants ? ` · ${variants + 1} wordings in rotation` : ''}
        </>
      ),
    },
    {
      step: 4,
      label: 'Extras',
      value: [
        isComment ? (draft.publicReply.trim() ? 'Public reply' : 'No public reply') : null,
        draft.requireFollow ? 'Followers only' : null,
        draft.followUpEnabled ? `Follow-up after ${draft.followUpHours}h` : null,
        `Up to ${draft.dailyCap} people per day`,
      ]
        .filter(Boolean)
        .join(' · '),
    },
  ];

  return (
    <>
      <Field id="automationName" label="Name" hint="Only you see this, in your list of automations.">
        <Input
          id="automationName"
          value={draft.name}
          onChange={(e) => set('name', e.target.value)}
          placeholder="For example: Free guide giveaway"
          autoComplete="off"
          maxLength={80}
        />
      </Field>

      <Section title="Summary">
        <dl className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
          {rows.map((row) => (
            <div key={row.label} className="flex items-start gap-3 px-3 py-2.5">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:gap-3">
                <dt className="shrink-0 text-xs font-semibold text-[var(--fg-muted)] sm:w-28 sm:pt-0.5">
                  {row.label}
                </dt>
                <dd className="min-w-0 flex-1 text-sm break-words">{row.value}</dd>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="-my-1 shrink-0"
                aria-label={`Edit ${row.label}`}
                onClick={() => onEdit(row.step)}
              >
                <Pencil aria-hidden="true" />
                <span className="hidden sm:inline">Edit</span>
              </Button>
            </div>
          ))}
        </dl>
      </Section>

      <Section title="When saved">
        <div role="radiogroup" aria-label="Status after saving" className="grid gap-2 sm:grid-cols-3">
          {STATUS_OPTIONS.map((option) => (
            <Choice
              key={option.id}
              selected={statusChoice === option.id}
              title={option.label}
              blurb={option.blurb}
              onClick={() => setStatusChoice(option.id)}
            />
          ))}
        </div>
        {statusChoice === 'live' ? (
          <p className="text-xs leading-relaxed text-[var(--fg-muted)]">
            Instagram allows one private reply per comment, within 7 days of the comment.
          </p>
        ) : null}
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ *
 * Live preview
 * ------------------------------------------------------------------ */

/**
 * The conversation as the other person sees it in Instagram: your messages on
 * the left, theirs on the right, buttons inside the message bubble.
 */
function ConversationPreview({
  draft,
  handle,
  focus,
}: {
  draft: AutomationDraft;
  handle: string;
  focus: StepId;
}) {
  const keyword = draft.matchType === 'any' ? 'Interested!' : draft.keywords[0]?.trim() || 'LINK';
  const isComment = draft.triggerType === 'comment';
  const button = draft.openingButton.trim() || DEFAULT_BUTTON;
  const hl = (step: StepId) => focus === step;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-semibold text-[var(--fg-subtle)]">Preview · what they see</p>
      <div className="mx-auto w-full max-w-[360px] overflow-hidden rounded-[1.75rem] border-[5px] border-[var(--border-strong)] bg-[var(--bg)] shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-2.5 border-b border-[var(--border)] bg-[var(--bg-raised)] px-3.5 py-2.5">
          <span
            aria-hidden="true"
            className="flex size-8 items-center justify-center rounded-full bg-[var(--accent)] text-xs font-bold text-[var(--accent-fg)]"
          >
            {handle.slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{handle}</span>
            <span className="block text-[11px] text-[var(--fg-subtle)]">Instagram</span>
          </span>
        </div>

        <div className="flex min-h-72 flex-col gap-2.5 px-3 py-4 lg:max-h-[min(70vh,560px)] lg:overflow-y-auto">
          {isComment ? (
            <div
              className={cn(
                'rounded-xl border border-[var(--border)] bg-[var(--bg-raised)] p-2.5 transition-shadow duration-150',
                (hl('trigger') || hl('keywords') || hl('extras')) && 'ring-2 ring-[var(--accent)]/40',
              )}
            >
              <p className="text-[10px] font-semibold tracking-wide text-[var(--fg-subtle)] uppercase">
                On your post
              </p>
              <p className="mt-1 text-xs">
                <span className="font-semibold">you</span> {keyword}
              </p>
              {draft.publicReply.trim() ? (
                <p className="mt-1.5 border-l-2 border-[var(--border)] pl-2 text-xs">
                  <span className="font-semibold">{handle}</span>{' '}
                  <span className="break-words">{draft.publicReply.trim()}</span>
                </p>
              ) : null}
            </div>
          ) : (
            <Bubble mine highlight={hl('trigger') || hl('keywords')}>
              {draft.triggerType === 'story_reply' ? (
                <>
                  <span className="mb-0.5 block text-[10px] opacity-70">Replied to your story</span>
                  {keyword}
                </>
              ) : draft.triggerType === 'mention' ? (
                <span className="italic opacity-90">Mentioned you in their story</span>
              ) : (
                keyword
              )}
            </Bubble>
          )}

          {isComment ? <SystemLine>Direct message</SystemLine> : null}

          {draft.openingEnabled ? (
            <>
              <Bubble highlight={hl('opening')} buttons={[{ label: button }]}>
                {draft.openingText.trim() || (
                  <span className="text-[var(--fg-subtle)]">Your opening message</span>
                )}
              </Bubble>
              <Bubble mine>{button}</Bubble>
            </>
          ) : null}

          {draft.requireFollow ? (
            <>
              <SystemLine>Only if they do not follow you</SystemLine>
              <Bubble highlight={hl('extras')}>
                {draft.followPrompt.trim() || (
                  <span className="text-[var(--fg-subtle)]">Message for non-followers</span>
                )}
              </Bubble>
              <SystemLine>Once they follow</SystemLine>
            </>
          ) : null}

          <Bubble
            highlight={hl('link')}
            buttons={draft.link.trim() ? [{ label: LINK_BUTTON_TITLE, external: true }] : undefined}
          >
            {draft.dmText.trim() || (
              <span className="text-[var(--fg-subtle)]">Your message with the link</span>
            )}
          </Bubble>

          {draft.followUpEnabled ? (
            <>
              <SystemLine>
                {draft.followUpHours} hour{draft.followUpHours === 1 ? '' : 's'} later, if no reply
              </SystemLine>
              <Bubble highlight={hl('extras')}>
                {draft.followUpText.trim() || (
                  <span className="text-[var(--fg-subtle)]">Your follow-up message</span>
                )}
              </Bubble>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SystemLine({ children }: { children: React.ReactNode }) {
  return <p className="my-0.5 text-center text-[10px] font-medium text-[var(--fg-subtle)]">{children}</p>;
}

/**
 * One message. Buttons render inside the bubble, as full-width rows under the
 * text, the way Instagram shows a button template.
 */
function Bubble({
  children,
  mine,
  highlight,
  buttons,
}: {
  children: React.ReactNode;
  mine?: boolean;
  highlight?: boolean;
  buttons?: { label: string; external?: boolean }[];
}) {
  return (
    <div className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[85%] overflow-hidden rounded-2xl text-[13px] leading-snug transition-shadow duration-150',
          mine
            ? 'rounded-br-md bg-[var(--accent)] text-[var(--accent-fg)]'
            : 'rounded-bl-md border border-[var(--border)] bg-[var(--bg-raised)] text-[var(--fg)]',
          buttons && 'w-[85%]',
          highlight && 'ring-2 ring-[var(--accent)]/40 ring-offset-2 ring-offset-[var(--bg)]',
        )}
      >
        <div className="px-3 py-2 break-words whitespace-pre-wrap">{children}</div>
        {buttons?.map((b) => (
          <div
            key={b.label}
            className="flex items-center justify-center gap-1.5 border-t border-[var(--border)] px-3 py-2 text-center text-[13px] font-semibold"
          >
            {b.label}
            {b.external ? (
              <ExternalLink aria-hidden="true" className="size-3 text-[var(--fg-subtle)]" />
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
