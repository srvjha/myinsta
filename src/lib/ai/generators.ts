import { CAPTION_SYSTEM } from './prompts';
import { generateValidated } from './validated';
import {
  captionVariantsSchema,
  type CaptionLanguage,
  type CaptionLength,
  type CaptionVariants,
} from './schemas';
import { getVoiceProfile, renderVoiceProfile } from './voice';

/**
 * Captions for a finished reel, plus hashtags tiered against this account's
 * own measured performance rather than a generic popularity list.
 */
export async function generateCaptions(input: {
  topic: string;
  transcript?: string | null;
  angle?: string | null;
  language: CaptionLanguage;
  length?: CaptionLength;
  provenHashtags?: { tag: string; uses: number; avgEngagement: number | null }[];
  publishedTopics?: string[];
}): Promise<{ captions: CaptionVariants; model: string }> {
  const voice = await getVoiceProfile();

  const proven = (input.provenHashtags ?? [])
    .slice(0, 12)
    .map(
      (h) =>
        `#${h.tag} — used ${h.uses}x, ${h.avgEngagement === null ? 'no engagement data' : `${(h.avgEngagement * 100).toFixed(2)}% avg engagement`}`,
    )
    .join('\n');

  const prompt = [
    `Topic: ${input.topic}`,
    `Language: ${input.language}`,
    input.angle ? `Angle the creator asked for: ${input.angle}` : '',
    input.transcript
      ? 'GROUNDING ONLY — this is what the reel says. Use it to get the claim and ' +
        'the terminology right. Do not summarise it, quote it, or walk through it:\n' +
        `"""\n${input.transcript.slice(0, 4000)}\n"""`
      : 'No transcript available — write from the topic alone.',
    '',
    input.length === 'long'
      ? 'LENGTH: long. hook plus 3 or 4 body lines, about 60-90 words in total. ' +
        'The extra room is for one concrete detail or a second angle — not for ' +
        'recapping more of the reel.'
      : 'LENGTH: short. hook plus 2 body lines, 40 words at the very most. ' +
        'Short is the default because the first line is what gets read; if a line ' +
        'is not earning its place, cut it.',
    '',
    proven
      ? `Hashtags this account has already proven, with measured engagement:\n${proven}`
      : 'No hashtag history yet, so treat every suggestion as untested and say so in the caveat.',
    '',
    renderVoiceProfile(voice),
    '',
    'Give 3 variants with different angles: one comment-to-DM, one how-it-works, one question-led.',
    '',
    `Return JSON: { "variants": [{ "angle", "language", "hook", "body", "cta", "commentKeyword", "fit", "why" }], "hashtags": [{ "tag", "tier" }], "caveat" }

body is an ARRAY of separate lines. cta is a string or null. Do not return "text".

Allowed values, exactly as written:
  language: hinglish | english | hindi   (use "${input.language}" for every variant)
  tier:     proven | related | reach
commentKeyword is null when the caption does not ask for a comment.`,
  ]
    .filter(Boolean)
    .join('\n');

  const { data, model } = await generateValidated(
    captionVariantsSchema,
    (retry) => (retry ? `${prompt}\n\n${retry}` : prompt),
    { system: CAPTION_SYSTEM, purpose: 'script', temperature: 0.85 },
  );

  return { captions: data, model };
}
