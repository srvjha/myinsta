import { DAY_LABELS, type PatternCell } from '@/lib/metrics/analytics';
import { Empty } from '@/components/ui/empty';
import { formatPercent, pluralise } from '@/lib/utils';

const HOUR_TICKS = [0, 3, 6, 9, 12, 15, 18, 21];

function hourLabel(hour: number) {
  if (hour === 0) return '12a';
  if (hour === 12) return '12p';
  return hour < 12 ? `${hour}a` : `${hour - 12}p`;
}

/**
 * Day-by-hour grid of when posts went out, shaded by engagement.
 *
 * A grid rather than a chart because the question is "which slots have I
 * never tried", and empty cells answer that far better than a line would.
 */
export function PostingHeatmap({ cells, timeZone }: { cells: PatternCell[]; timeZone: string }) {
  const used = cells.filter((c) => c.posts > 0);
  if (used.length === 0) {
    return <Empty title="No posting pattern yet">Publish times arrive with the first ingest.</Empty>;
  }

  const engagements = used
    .map((c) => c.avgEngagement)
    .filter((v): v is number => v !== null);
  const maxEngagement = engagements.length ? Math.max(...engagements) : 0;

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto overscroll-x-contain">
        <div className="min-w-[640px]">
          <div className="flex gap-1 pl-9">
            {Array.from({ length: 24 }, (_, hour) => (
              <div key={hour} className="flex-1 text-center text-[10px] text-[var(--fg-subtle)]">
                {HOUR_TICKS.includes(hour) ? hourLabel(hour) : ''}
              </div>
            ))}
          </div>

          {DAY_LABELS.map((day, dayIndex) => (
            <div key={day} className="mt-1 flex items-center gap-1">
              <div className="w-8 shrink-0 text-right text-[11px] text-[var(--fg-muted)]">
                {day}
              </div>
              {Array.from({ length: 24 }, (_, hour) => {
                const cell = cells.find((c) => c.day === dayIndex && c.hour === hour);
                const posts = cell?.posts ?? 0;
                const engagement = cell?.avgEngagement ?? null;
                // Shade by engagement where known, otherwise mark that a post
                // happened here at all.
                const intensity =
                  engagement !== null && maxEngagement > 0
                    ? 0.25 + (engagement / maxEngagement) * 0.75
                    : posts > 0
                      ? 0.2
                      : 0;

                return (
                  <div
                    key={hour}
                    title={
                      posts > 0
                        ? `${day} ${hourLabel(hour)} · ${pluralise(posts, 'post')}${
                            engagement !== null ? ` · ${formatPercent(engagement, 2)} engagement` : ''
                          }`
                        : `${day} ${hourLabel(hour)} · never posted`
                    }
                    className="h-5 flex-1 rounded-[3px] border border-[var(--border)]"
                    style={
                      intensity > 0
                        ? { backgroundColor: 'var(--accent)', opacity: intensity }
                        : undefined
                    }
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="text-xs text-[var(--fg-subtle)]">
        Shaded by average engagement, in {timeZone.replace('_', ' ')}. Empty cells are slots never
        tried — at {used.length} filled slots there is far more untested than tested.
      </p>
    </div>
  );
}
