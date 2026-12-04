'use client';

import { useRouter } from 'next/navigation';

import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, Check, Copy, Hash, ImagePlus, Loader2, Sparkles, Upload, X } from 'lucide-react';
import Link from 'next/link';
import { PhonePreview } from '@/components/phone-preview';
import { ScheduleDialog, type ScheduleResult } from '@/components/schedule-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Empty } from '@/components/ui/empty';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { captionToText, CAPTION_LENGTHS, type CaptionLength } from '@/lib/ai/schemas';
import type { CaptionLanguage, CaptionVariants } from '@/lib/ai/schemas';
import type { CaptionJob } from '@/lib/db/schema';
import { cn, formatDuration, formatPercent } from '@/lib/utils';

const TIER_HINT: Record<string, string> = {
  proven: 'Used on 2+ of your posts and performed',
  related: 'Same niche, untested here',
  reach: 'Bigger audience, looser relevance',
};

/** Instagram's cap for a Reels cover. */
const MAX_COVER_BYTES = 8 * 1024 * 1024;

/** Instagram allows 30, but relevance decays fast past a focused set. */
const HASHTAG_SOFT_LIMIT = 10;

export function ReelComposer({
  aiReady,
  timeZone,
  bestTimes,
}: {
  aiReady: boolean;
  timeZone: string;
  bestTimes: string[];
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);

  const [job, setJob] = useState<CaptionJob | null>(null);
  const [topic, setTopic] = useState('');
  const [angle, setAngle] = useState('');
  const router = useRouter();
  const [language, setLanguage] = useState<CaptionLanguage>('english');
  // Short by default. The first line is what gets read; the rest is for the
  // people already interested, and there are fewer of those than it feels like.
  const [length, setLength] = useState<CaptionLength>('short');
  const [transcript, setTranscript] = useState<string | null>(null);

  const [data, setData] = useState<CaptionVariants | null>(null);
  const [chosen, setChosen] = useState(0);
  const [caption, setCaption] = useState('');
  const [picked, setPicked] = useState<string[]>([]);

  /** The picked cover, previewed locally; `stored` is its name on the server for this job. */
  const [cover, setCover] = useState<{ file: File; preview: string; stored: string | null } | null>(
    null,
  );
  const [coverBusy, setCoverBusy] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);

  const [busy, setBusy] = useState<'upload' | 'captions' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [queued, setQueued] = useState<{ when: string | null; permalink?: string | null } | null>(
    null,
  );

  const videoUrl = job ? `/api/captions/video/${job.id}` : null;

  // Object URLs hold the file in memory until revoked.
  const coverPreview = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (coverPreview.current) URL.revokeObjectURL(coverPreview.current);
    },
    [],
  );

  /** Stores the cover next to this job's video. Returns the stored name, or null. */
  async function uploadCover(jobId: string, file: File): Promise<string | null> {
    setCoverBusy(true);
    setCoverError(null);
    const res = await fetch(`/api/captions/cover?job=${encodeURIComponent(jobId)}`, {
      method: 'POST',
      headers: { 'content-type': file.type || 'application/octet-stream' },
      body: file,
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string; file?: string };
    setCoverBusy(false);
    if (!res.ok || !body.file) {
      setCoverError(body.error ?? 'Cover upload failed.');
      return null;
    }
    const stored = body.file;
    // Only record it if this is still the picked file.
    setCover((current) => (current?.file === file ? { ...current, stored } : current));
    return stored;
  }

  function pickCover(file: File) {
    setCoverError(null);
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      setCoverError('Covers must be a JPG or PNG.');
      return;
    }
    if (file.size > MAX_COVER_BYTES) {
      setCoverError('Covers are capped at 8 MB.');
      return;
    }
    if (coverPreview.current) URL.revokeObjectURL(coverPreview.current);
    const preview = URL.createObjectURL(file);
    coverPreview.current = preview;
    setCover({ file, preview, stored: null });
    if (job) void uploadCover(job.id, file);
  }

  function removeCover() {
    if (coverPreview.current) URL.revokeObjectURL(coverPreview.current);
    coverPreview.current = null;
    setCover(null);
    setCoverError(null);
    if (coverInput.current) coverInput.current.value = '';
  }

  const fullCaption = useMemo(
    () => (picked.length ? `${caption}\n\n${picked.map((t) => `#${t}`).join(' ')}` : caption),
    [caption, picked],
  );

  async function upload(file: File) {
    setBusy('upload');
    setError(null);

    const res = await fetch('/api/captions/upload', {
      method: 'POST',
      headers: { 'content-type': file.type || 'video/mp4', 'x-file-name': encodeURIComponent(file.name) },
      body: file,
      duplex: 'half',
    } as RequestInit);

    const body = (await res.json().catch(() => ({}))) as { error?: string; job?: CaptionJob };
    setBusy(null);

    if (!res.ok || !body.job) {
      setError(body.error ?? 'Upload failed.');
      return;
    }
    setJob(body.job);
    // A cover picked before the video (or for the previous video) belongs
    // with this one now.
    if (cover) {
      setCover({ ...cover, stored: null });
      void uploadCover(body.job.id, cover.file);
    }
    if (!topic) setTopic(file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '));
  }

  async function generate() {
    if (!topic.trim()) {
      setError('Give it a topic first — even a few words.');
      return;
    }
    setBusy('captions');
    setError(null);

    const res = await fetch('/api/ai/captions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ topic, angle: angle || null, language, length, transcript }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      captions?: CaptionVariants;
    };
    setBusy(null);

    if (!res.ok || !body.captions) {
      setError(body.error ?? 'Caption generation failed.');
      return;
    }

    setData(body.captions);
    setChosen(0);
    const first = body.captions.variants[0];
    setCaption(first ? captionToText(first) : '');
    setPicked(
      body.captions.hashtags
        .filter((h) => h.tier === 'proven')
        .slice(0, 5)
        .map((h) => h.tag),
    );
  }

  function toggleTag(tag: string) {
    setPicked((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  }

  async function confirmSchedule(result: ScheduleResult) {
    if (!job) {
      setError('Upload the reel first — there is nothing to publish yet.');
      return;
    }
    if (cover && !cover.stored) {
      setError(
        coverBusy
          ? 'The cover is still uploading — try again in a moment.'
          : 'The cover did not upload. Remove it or pick it again.',
      );
      return;
    }
    setBusy('captions');
    setError(null);

    const res = await fetch('/api/schedule', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        captionJobId: job.id,
        caption: fullCaption,
        hashtags: picked,
        scheduledFor: result.scheduledFor,
        commentKeyword: data?.variants[chosen]?.commentKeyword ?? null,
        coverFile: cover?.stored ?? null,
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string; post?: { id: number } };

    if (!res.ok || !body.post) {
      setBusy(null);
      setError(body.error ?? 'Could not queue that.');
      return;
    }

    // Publishing now is a separate, explicit call, so a queued post is never
    // published by the act of saving it.
    if (result.publishNow) {
      const publish = await fetch(`/api/schedule?id=${body.post.id}`, { method: 'PUT' });
      const published = (await publish.json().catch(() => ({}))) as {
        error?: string;
        permalink?: string | null;
      };
      setBusy(null);
      if (!publish.ok) {
        setError(published.error ?? 'Publishing failed. The post is still queued as a draft.');
        return;
      }
      setScheduling(false);
      setQueued({ when: null, permalink: published.permalink ?? null });
      // The queue below is server-rendered, so without this it keeps saying
      // "Nothing queued" while the banner above says the opposite.
      router.refresh();
      return;
    }

    setBusy(null);
    setScheduling(false);
    setQueued({ when: result.scheduledFor });
    router.refresh();
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
      <ScheduleDialog
        open={scheduling}
        busy={busy === 'captions'}
        timeZone={timeZone}
        bestTimes={bestTimes}
        coverUrl={cover?.preview ?? null}
        onClose={() => setScheduling(false)}
        onConfirm={confirmSchedule}
      />

      <div className="flex flex-col gap-5">
        <Card>
          <CardHeader
            title="The Reel"
            description="Optional — captions work from a topic alone. Uploading lets the preview show the real video, and is needed to schedule it."
            as="h2"
          />
          <CardBody className="flex flex-col gap-4">
            <input
              ref={fileInput}
              type="file"
              accept="video/mp4,video/quicktime,video/webm"
              className="sr-only"
              id="composer-file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void upload(file);
              }}
            />

            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="secondary"
                onClick={() => fileInput.current?.click()}
                disabled={busy === 'upload'}
              >
                {busy === 'upload' ? (
                  <Loader2 aria-hidden="true" className="animate-spin" />
                ) : (
                  <Upload aria-hidden="true" />
                )}
                {busy === 'upload' ? 'Uploading…' : job ? 'Replace Video' : 'Upload Reel'}
              </Button>

              {job ? (
                <Badge tone="outline">
                  {job.width}×{job.height} · {formatDuration(Number(job.durationSeconds))}
                </Badge>
              ) : null}
            </div>

            <input
              ref={coverInput}
              type="file"
              accept="image/jpeg,image/png"
              className="sr-only"
              id="composer-cover"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) pickCover(file);
              }}
            />

            <div className="flex flex-wrap items-start gap-3 border-t border-[var(--border)] pt-4">
              {cover ? (
                <img
                  src={cover.preview}
                  alt="Cover preview"
                  width={72}
                  height={128}
                  className="h-32 w-[72px] shrink-0 rounded-lg border border-[var(--border)] bg-[var(--bg-sunken)] object-cover"
                />
              ) : null}
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div>
                  <p className="text-sm font-semibold">Cover image</p>
                  <p className="text-xs text-[var(--fg-muted)]">
                    Optional. JPG or PNG, 9:16, up to 8 MB. Without one, Instagram picks a frame.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => coverInput.current?.click()}
                    disabled={coverBusy}
                  >
                    {coverBusy ? (
                      <Loader2 aria-hidden="true" className="animate-spin" />
                    ) : (
                      <ImagePlus aria-hidden="true" />
                    )}
                    {coverBusy ? 'Saving…' : cover ? 'Replace Cover' : 'Add Cover'}
                  </Button>
                  {cover ? (
                    <Button variant="ghost" size="sm" onClick={removeCover} disabled={coverBusy}>
                      <X aria-hidden="true" />
                      Remove
                    </Button>
                  ) : null}
                  {cover && !job ? (
                    <span className="text-xs text-[var(--fg-subtle)]">Saved once the reel is uploaded.</span>
                  ) : null}
                </div>
                {coverError ? (
                  <p role="alert" className="text-xs text-[var(--bad)]">
                    {coverError}
                  </p>
                ) : null}
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="The Brief" as="h2" />
          <CardBody className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,160px)]">
              <Field id="topic" label="Topic">
                <Input
                  id="topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  autoComplete="off"
                  placeholder="Horizontal vs vertical scaling…"
                />
              </Field>
              <Field id="language" label="Language">
                <Select
                  id="language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as CaptionLanguage)}
                >
                  <option value="english">English</option>
                  <option value="hindi">Hindi</option>
                  <option value="hinglish">Hinglish</option>
                </Select>
              </Field>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold tracking-wide text-[var(--fg-muted)] uppercase">
                Length
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {CAPTION_LENGTHS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={length === option}
                    onClick={() => setLength(option)}
                    className={cn(
                      'rounded-full border px-3.5 py-1.5 text-xs font-semibold capitalize',
                      'transition-colors duration-150',
                      length === option
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border-strong)] text-[var(--fg-muted)] hover:bg-[var(--bg-sunken)]',
                    )}
                  >
                    {option}
                  </button>
                ))}
                <span className="text-xs text-[var(--fg-subtle)]">
                  {length === 'short'
                    ? 'Hook plus two lines, 40 words at most.'
                    : 'Hook plus three or four lines, 60–90 words.'}
                </span>
              </div>
            </div>

            <Field
              id="angle"
              label="Angle"
              hint="Optional. What you want it to push — a keyword DM, a series tease, a hard claim."
            >
              <Input
                id="angle"
                value={angle}
                onChange={(e) => setAngle(e.target.value)}
                autoComplete="off"
                placeholder="Push the comment-to-DM for the scaling cheatsheet…"
              />
            </Field>

            <Field
              id="transcript"
              label="Transcript"
              hint="Optional. Paste what you actually say, so the caption gets the claim and terms right."
            >
              <Textarea
                id="transcript"
                value={transcript ?? ''}
                onChange={(e) => setTranscript(e.target.value || null)}
                className="min-h-20"
                placeholder="Tumhe lagta hai scaling ka matlab bade server…"
              />
            </Field>

            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" onClick={generate} disabled={!aiReady || busy !== null}>
                {busy === 'captions' ? (
                  <Loader2 aria-hidden="true" className="animate-spin" />
                ) : (
                  <Sparkles aria-hidden="true" />
                )}
                {busy === 'captions' ? 'Writing…' : data ? 'Regenerate' : 'Write Captions'}
              </Button>
              <p aria-live="polite" className="text-sm text-[var(--bad)]">
                {!aiReady ? 'No AI provider configured. Set ENABLE_OPENAI=true and OPENAI_API_KEY.' : error}
              </p>
            </div>
          </CardBody>
        </Card>

        {data ? (
          <>
            <Card>
              <CardHeader
                title="Pick an Angle"
                description="Fit is a guess against your own history, not a forecast."
                as="h2"
              />
              <CardBody className="flex flex-col gap-3">
                <div className="flex flex-wrap gap-2">
                  {data.variants.map((variant, index) => (
                    <button
                      key={variant.angle}
                      type="button"
                      aria-pressed={chosen === index}
                      onClick={() => {
                        setChosen(index);
                        setCaption(captionToText(variant));
                      }}
                      className={cn(
                        'flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm transition-colors duration-150',
                        chosen === index
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                          : 'border-[var(--border-strong)] hover:bg-[var(--bg-sunken)]',
                      )}
                    >
                      {variant.angle}
                      <span className="tnum text-xs opacity-70">
                        {formatPercent(variant.fit, 0)}
                      </span>
                    </button>
                  ))}
                </div>

                <p className="text-sm leading-relaxed text-[var(--fg-muted)]">
                  {data.variants[chosen]?.why}
                </p>

                {data.variants[chosen]?.commentKeyword ? (
                  <p className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--bg-sunken)] px-3 py-2 text-sm">
                    <span className="font-semibold">
                      Keyword: “{data.variants[chosen].commentKeyword}”
                    </span>
                    <Link
                      href="/automations"
                      className="font-semibold text-[var(--accent)] underline decoration-[var(--fg-subtle)] underline-offset-4"
                    >
                      Set up the auto-DM
                    </Link>
                  </p>
                ) : null}

                <Field id="caption" label="Caption">
                  <Textarea
                    id="caption"
                    value={caption}
                    onChange={(e) => {
                      setCaption(e.target.value);
                      setCopied(false);
                    }}
                    className="min-h-44"
                    maxLength={2200}
                  />
                </Field>
                <p className="tnum text-xs text-[var(--fg-subtle)]">
                  {fullCaption.length} / 2,200 characters
                </p>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    <Hash aria-hidden="true" className="size-4 text-[var(--fg-muted)]" />
                    Hashtags
                  </span>
                }
                description="Tiered against your own measured performance, not a generic popularity list."
                as="h2"
                action={
                  <Badge tone={picked.length > HASHTAG_SOFT_LIMIT ? 'warn' : 'outline'}>
                    {picked.length} selected
                  </Badge>
                }
              />
              <CardBody className="flex flex-col gap-3">
                {(['proven', 'related', 'reach'] as const).map((tier) => {
                  const rows = data.hashtags.filter((h) => h.tier === tier);
                  if (rows.length === 0) return null;
                  return (
                    <div key={tier}>
                      <p className="text-xs font-semibold tracking-wide text-[var(--fg-muted)] uppercase">
                        {tier} · {TIER_HINT[tier]}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {rows.map((row) => (
                          <button
                            key={row.tag}
                            type="button"
                            aria-pressed={picked.includes(row.tag)}
                            onClick={() => toggleTag(row.tag)}
                            className={cn(
                              'rounded-lg border px-2 py-1 text-xs font-medium transition-colors duration-150',
                              picked.includes(row.tag)
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                : 'border-[var(--border-strong)] text-[var(--fg-muted)] hover:bg-[var(--bg-sunken)]',
                            )}
                          >
                            #{row.tag}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}

                {picked.length > HASHTAG_SOFT_LIMIT ? (
                  <p className="text-xs text-[var(--warn)]">
                    Instagram permits 30, but relevance decays fast past a focused set. Above{' '}
                    {HASHTAG_SOFT_LIMIT} you are mostly adding noise.
                  </p>
                ) : null}
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Ship It" as="h2" />
              <CardBody className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="primary"
                    onClick={() => {
                      void navigator.clipboard?.writeText(fullCaption);
                      setCopied(true);
                    }}
                  >
                    {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                    {copied ? 'Copied' : 'Copy Caption + Hashtags'}
                  </Button>
                  {job ? (
                    <Button
                      variant="primary"
                      onClick={() => setScheduling(true)}
                      disabled={!caption.trim()}
                      title={caption.trim() ? undefined : 'Write a caption first'}
                    >
                      <CalendarClock aria-hidden="true" />
                      Schedule or Publish
                    </Button>
                  ) : null}

                  {job ? (
                    <Button asChild variant="secondary">
                      <a href={`/api/captions/video/${job.id}`} download>
                        Download Reel
                      </a>
                    </Button>
                  ) : null}
                </div>

                {queued ? (
                  <p className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--good-soft)] px-3 py-2 text-sm text-[var(--good)]">
                    <Check aria-hidden="true" className="size-4 shrink-0" />
                    {queued.when
                      ? `Queued for ${new Date(queued.when).toLocaleString()}.`
                      : 'Published.'}
                    {queued.permalink ? (
                      <a
                        href={queued.permalink}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="font-semibold underline underline-offset-4"
                      >
                        See it on Instagram
                      </a>
                    ) : null}
                  </p>
                ) : null}

                <p className="max-w-prose text-sm leading-relaxed text-[var(--fg-muted)]">
                  Meta pulls the video and cover from a public URL rather than accepting an
                  upload, so they are served from this server (or uploaded to storage when it is
                  not public). Scheduled posts fire from the server, which has to be running at
                  that time.
                </p>

                <p className="text-xs leading-relaxed text-[var(--fg-subtle)]">{data.caveat}</p>
              </CardBody>
            </Card>
          </>
        ) : (
          <Empty title="No captions yet">
            Give it a topic and press Write Captions. It returns three angles — a comment-to-DM, a
            how-it-works and a question-led — with hashtags ranked by what has actually worked on
            this account.
          </Empty>
        )}
      </div>

      <div className="xl:sticky xl:top-5 xl:self-start">
        <PhonePreview videoUrl={videoUrl} caption={caption} hashtags={picked} />
      </div>
    </div>
  );
}
