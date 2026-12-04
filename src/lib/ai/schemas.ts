import { z } from 'zod';

export const CAPTION_LANGUAGES = ['hinglish', 'english', 'hindi'] as const;
export type CaptionLanguage = (typeof CAPTION_LANGUAGES)[number];

export const CAPTION_LENGTHS = ['short', 'long'] as const;
export type CaptionLength = (typeof CAPTION_LENGTHS)[number];

export const captionVariantsSchema = z.object({
  variants: z
    .array(
      z.object({
        /** A short label for the angle, e.g. "comment keyword" or "how to". */
        angle: z.string().min(1).max(28),
        language: z.enum(CAPTION_LANGUAGES),
        /**
         * The caption as one block, assembled from the parts below rather
         * than written freehand. Asking for a "caption" got the reel's
         * narration retyped; asking for a hook and two or three lines gets a
         * caption.
         */
        text: z.string().min(1).max(2000).optional(),
        /** First line, which is all Instagram shows before "more". */
        hook: z.string().min(1).max(125),
        /**
         * Two or three short lines under the hook. Never a retelling of the
         * reel — someone who has read the caption should still need to watch.
         */
        body: z.array(z.string().min(1).max(180)).min(1).max(4),
        /** Closing line: the comment ask, a question, or nothing. */
        cta: z.string().max(180).nullable().optional(),
        /** The keyword to put in a comment-to-DM rule, when the caption asks. */
        commentKeyword: z.string().max(20).nullable(),
        /** 0..1 fit against this account's history. Explicitly a guess. */
        fit: z.number().min(0).max(1),
        why: z.string().min(1),
      }),
    )
    .min(2)
    .max(4),
  hashtags: z
    .array(
      z.object({
        /**
         * Stored bare, without the '#'. Models return it both ways and the
         * UI adds its own, which is how "##backenddeveloper" happens.
         */
        tag: z
          .string()
          .min(2)
          .max(40)
          .transform((value) => value.trim().replace(/^#+/, '')),
        tier: z.enum(['proven', 'related', 'reach']),
      }),
    )
    .max(24),
  caveat: z.string().min(1),
});
export type CaptionVariants = z.infer<typeof captionVariantsSchema>;
export type CaptionVariant = CaptionVariants['variants'][number];

/**
 * The caption as it gets pasted.
 *
 * Assembled here rather than trusted from the model, so the shape is the same
 * every time: the comment ask on the first line for a comment-to-DM caption
 * (it is the only line most people read), the two or three lines under it,
 * and the closing line last. Hashtags are appended by the caller, after a
 * blank line, so they never sit inside the prose.
 */
export function captionToText(variant: CaptionVariant): string {
  const parts = [variant.hook.trim(), variant.body.map((line) => line.trim()).join('\n')];
  const cta = variant.cta?.trim();
  // A comment ask already on the first line must not be repeated at the end.
  if (cta && !variant.hook.toLowerCase().includes(cta.toLowerCase().slice(0, 12))) {
    parts.push(cta);
  }
  return parts.filter(Boolean).join('\n\n');
}
