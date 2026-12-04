'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, CalendarClock, Check, Loader2, Send, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { cn, formatDateTime } from '@/lib/utils';

/** Three-hour blocks, because a scheduler at minute precision is false comfort. */
const TIMES = [
  '07:00', '09:00', '11:00', '13:00',
  '15:00', '17:00', '18:00', '19:00',
  '20:00', '21:00', '22:00', '23:00',
];

/** How far `timeZone` is ahead of UTC at `at`, in milliseconds. */
function zoneOffset(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const wall = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return wall - (at - (at % 1000));
}

/**
 * The instant at which the wall clock in `timeZone` reads this date and time.
 * The browser may sit in another zone, so its own setHours would be wrong.
 */
function zonedInstant(day: Date, hours: number, minutes: number, timeZone: string): Date {
  const wall = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes);
  // Second pass settles the offset when the first guess lands across a DST change.
  const guess = wall - zoneOffset(wall, timeZone);
  return new Date(wall - zoneOffset(guess, timeZone));
}

export type ScheduleResult = { scheduledFor: string | null; publishNow: boolean };

/**
 * Picks when a reel goes out.
 *
 * Publishing is irreversible from here — Instagram has no unpublish API — so
 * "Publish now" asks a second time, and the button that confirms names what
 * it will do rather than saying "OK".
 */
export function ScheduleDialog({
  open,
  onClose,
  onConfirm,
  busy,
  timeZone,
  bestTimes,
  coverUrl,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (result: ScheduleResult) => void;
  busy?: boolean;
  timeZone: string;
  /** From the dashboard's own history, so the hint is this account's. */
  bestTimes?: string[];
  /** Preview of the picked cover image, if any. */
  coverUrl?: string | null;
}) {
  const [date, setDate] = useState<Date | undefined>(() => new Date());
  const [time, setTime] = useState('19:00');
  const [confirmingNow, setConfirmingNow] = useState(false);

  const scheduledAt = useMemo(() => {
    if (!date) return null;
    const [hours, minutes] = time.split(':').map(Number);
    return zonedInstant(date, hours, minutes, timeZone);
  }, [date, time, timeZone]);

  const inPast = scheduledAt ? scheduledAt.getTime() < Date.now() : false;

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Schedule this reel"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
    >
      <div className="card flex max-h-[90dvh] w-full max-w-lg flex-col overflow-y-auto overscroll-contain">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">When should this go out?</h2>
            <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
              Times are {timeZone.replace('_', ' ')}.
            </p>
          </div>
          <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
            <X aria-hidden="true" />
          </Button>
        </div>

        <div className="flex flex-col gap-4 px-4 py-4">
          <Calendar
            selected={date}
            onSelect={setDate}
            // Yesterday is never a valid answer here.
            disabled={(day) => day < new Date(new Date().setHours(0, 0, 0, 0))}
          />

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold tracking-wide text-[var(--fg-muted)] uppercase">
              Time
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {TIMES.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={time === option}
                  onClick={() => setTime(option)}
                  className={cn(
                    'tnum rounded-lg border px-2 py-1.5 text-sm font-medium',
                    'transition-[background-color,border-color,color] duration-150',
                    time === option
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-strong)] text-[var(--fg-muted)] hover:bg-[var(--bg-sunken)]',
                  )}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          {bestTimes?.length ? (
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--fg-subtle)]">
              Your best windows so far:
              {bestTimes.slice(0, 3).map((slot) => (
                <Badge key={slot} tone="outline">
                  {slot}
                </Badge>
              ))}
              <span className="w-full">
                From your own posts, most on a single sample — a hint, not a rule.
              </span>
            </p>
          ) : null}

          {scheduledAt ? (
            <p
              className={cn(
                'rounded-lg px-3 py-2 text-sm',
                inPast
                  ? 'bg-[var(--bad-soft)] text-[var(--bad)]'
                  : 'bg-[var(--bg-sunken)] text-[var(--fg-muted)]',
              )}
            >
              {inPast
                ? 'That time has already passed. Pick a later one.'
                : `Goes out ${formatDateTime(scheduledAt, timeZone)}.`}
            </p>
          ) : null}

          <div className="flex items-center gap-3 rounded-lg bg-[var(--bg-sunken)] px-3 py-2">
            {coverUrl ? (
              <img
                src={coverUrl}
                alt="Cover"
                width={36}
                height={64}
                className="h-16 w-9 shrink-0 rounded-md border border-[var(--border)] object-cover"
              />
            ) : null}
            <p className="text-xs text-[var(--fg-muted)]">
              {coverUrl
                ? 'This cover goes up with the reel.'
                : 'No cover picked, so Instagram uses a frame from the video.'}
            </p>
          </div>

          <p className="text-xs leading-relaxed text-[var(--fg-subtle)]">
            Scheduled posts fire from the server, so it has to be running at that time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] px-4 py-3">
          {confirmingNow ? (
            <>
              <span className="mr-auto flex min-w-0 items-center gap-1.5 text-sm text-[var(--warn)]">
                <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
                This posts to Instagram immediately and cannot be undone here.
              </span>
              <Button variant="ghost" onClick={() => setConfirmingNow(false)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => onConfirm({ scheduledFor: null, publishNow: true })}
              >
                {busy ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Send aria-hidden="true" />}
                Publish It Now
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="ghost"
                className="mr-auto"
                disabled={busy}
                onClick={() => setConfirmingNow(true)}
              >
                <Send aria-hidden="true" />
                Publish now instead
              </Button>
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={busy || !scheduledAt || inPast}
                onClick={() =>
                  onConfirm({ scheduledFor: scheduledAt?.toISOString() ?? null, publishNow: false })
                }
              >
                {busy ? (
                  <Loader2 aria-hidden="true" className="animate-spin" />
                ) : (
                  <CalendarClock aria-hidden="true" />
                )}
                Schedule
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export { Check };
