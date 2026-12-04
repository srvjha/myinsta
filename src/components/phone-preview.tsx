'use client';

import { Bookmark, Heart, MessageCircle, MoreHorizontal, Music2, Send } from 'lucide-react';
import { formatCompact, truncate } from '@/lib/utils';

/**
 * Instagram's own reel frame, so the caption is judged the way it will
 * actually be seen: one line before "more", overlaid on the video, with the
 * action rail eating the right edge.
 */
export function PhonePreview({
  videoUrl,
  caption,
  hashtags,
  handle = 'your.account',
  likes = 0,
  comments = 0,
}: {
  videoUrl: string | null;
  caption: string;
  hashtags: string[];
  handle?: string;
  likes?: number;
  comments?: number;
}) {
  const firstLine = caption.split('\n').find((line) => line.trim()) ?? '';

  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-xs font-semibold tracking-[0.18em] text-[var(--fg-subtle)] uppercase">
        Live Preview
      </p>

      <div className="relative w-full max-w-[280px] overflow-hidden rounded-[2rem] border-[6px] border-[var(--border-strong)] bg-black shadow-[var(--shadow-card)]">
        <div className="relative aspect-[9/16] w-full">
          {videoUrl ? (
            // Muted and looping: this is a layout check, not playback.
            <video
              src={videoUrl}
              className="absolute inset-0 size-full object-cover"
              muted
              loop
              playsInline
              controls={false}
              autoPlay
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center bg-[var(--bg-sunken)] text-xs text-[var(--fg-subtle)]">
              Upload a reel to preview
            </div>
          )}

          {/* Instagram darkens the lower third behind the caption. */}
          <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/85 to-transparent" />

          <div className="absolute right-2 bottom-16 flex flex-col items-center gap-3.5 text-white">
            <span className="flex flex-col items-center gap-0.5">
              <Heart aria-hidden="true" className="size-6" />
              <span className="tnum text-[10px]">{formatCompact(likes)}</span>
            </span>
            <span className="flex flex-col items-center gap-0.5">
              <MessageCircle aria-hidden="true" className="size-6" />
              <span className="tnum text-[10px]">{formatCompact(comments)}</span>
            </span>
            <Send aria-hidden="true" className="size-6" />
            <Bookmark aria-hidden="true" className="size-6" />
            <MoreHorizontal aria-hidden="true" className="size-5" />
          </div>

          <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1.5 p-3 pr-12 text-white">
            <span className="flex items-center gap-2">
              <span className="size-6 rounded-full bg-white/25" aria-hidden="true" />
              <span className="text-xs font-semibold" translate="no">
                @{handle}
              </span>
              <span className="rounded-md border border-white/60 px-1.5 py-0.5 text-[10px] font-semibold">
                Follow
              </span>
            </span>

            <p className="text-[11px] leading-snug">
              {truncate(firstLine, 70) || 'Your first line lands here.'}
              {firstLine.length > 70 || caption.includes('\n') ? (
                <span className="text-white/60"> more</span>
              ) : null}
            </p>

            {hashtags.length > 0 ? (
              <p className="truncate text-[10px] text-white/70">
                {hashtags.slice(0, 4).map((tag) => `#${tag}`).join(' ')}
              </p>
            ) : null}

            <span className="flex items-center gap-1 text-[10px] text-white/80">
              <Music2 aria-hidden="true" className="size-3" />
              <span translate="no">{handle}</span> · Original audio
            </span>
          </div>
        </div>
      </div>

      <p className="max-w-[280px] text-center text-[11px] leading-relaxed text-[var(--fg-subtle)]">
        Only the first line shows before &ldquo;more&rdquo;. Everything after it is for people
        already interested.
      </p>
    </div>
  );
}
