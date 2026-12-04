import { getSetting, setSetting } from '@/lib/settings';

export const VOICE_KEY = 'voice_profile';

export type VoiceProfile = {
  /** 5-8 of the creator's best-performing scripts, verbatim, as few-shots. */
  examples: { title: string; script: string }[];
  toneRules: string[];
  bannedPhrases: string[];
  signaturePatterns: string[];
};

/**
 * Voice preservation is a hard requirement, not a nice-to-have. A model
 * rewriting a creator's own register into generic marketing copy destroys
 * the asset. These defaults are deliberately neutral; each creator replaces
 * them with their own tone rules and example scripts on Settings.
 */
export const DEFAULT_VOICE: VoiceProfile = {
  examples: [],
  toneRules: [
    'Write the way the creator talks in their reels; match the example scripts when there are any.',
    'Second person, direct.',
    'One idea per reel. Never three.',
    'Land every abstract idea on a concrete, everyday example the audience knows.',
    'Short sentences. No sentence longer than about twelve words when spoken.',
    'Confident, never salesy. State the thing; do not sell the thing.',
  ],
  bannedPhrases: [
    'hi guys',
    'hey everyone',
    'in this video',
    'without further ado',
    'let us dive in',
    'game changer',
    'mind-blowing',
    'unlock the power',
    'in today’s digital world',
    'save this for later',
    'follow for more',
    'comment below',
    'like and subscribe',
  ],
  signaturePatterns: [
    'Open on a wrong assumption the viewer holds.',
    'Name the real mechanism in one sentence before explaining it.',
    'Close on a line that makes the opening line land harder the second time.',
  ],
};

export async function getVoiceProfile(): Promise<VoiceProfile> {
  const stored = await getSetting<Partial<VoiceProfile>>(VOICE_KEY, {});
  return {
    examples: stored.examples ?? DEFAULT_VOICE.examples,
    toneRules: stored.toneRules ?? DEFAULT_VOICE.toneRules,
    bannedPhrases: stored.bannedPhrases ?? DEFAULT_VOICE.bannedPhrases,
    signaturePatterns: stored.signaturePatterns ?? DEFAULT_VOICE.signaturePatterns,
  };
}

export async function saveVoiceProfile(profile: VoiceProfile) {
  await setSetting(VOICE_KEY, profile);
}

/** Rendered into every generation prompt. Mandatory context, not optional. */
export function renderVoiceProfile(profile: VoiceProfile): string {
  const examples =
    profile.examples.length > 0
      ? profile.examples
          .map((e, i) => `Example ${i + 1} — ${e.title}\n"""\n${e.script}\n"""`)
          .join('\n\n')
      : '(No verbatim examples saved yet. Follow the tone rules strictly and stay conservative; ' +
        'do not invent a register. Ask the creator to paste 5-8 past scripts on the Voice Profile page.)';

  return [
    'VOICE PROFILE — match this register exactly. This is a hard requirement.',
    '',
    'Tone rules:',
    ...profile.toneRules.map((r) => `- ${r}`),
    '',
    'Signature structural patterns:',
    ...profile.signaturePatterns.map((r) => `- ${r}`),
    '',
    'Banned phrases (never output these, in any casing):',
    profile.bannedPhrases.map((p) => `"${p}"`).join(', '),
    '',
    'Verbatim few-shot examples of the creator’s own scripts:',
    examples,
  ].join('\n');
}
