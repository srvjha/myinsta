/**
 * The vocabulary shared by the builder UI and the runner.
 *
 * Nothing here is gated. Where Instagram itself imposes a condition — a
 * permission that has to be on the token, or a 24-hour messaging window —
 * that condition is stated on the trigger as `requires`, because the honest
 * version of a locked feature is an explanation, not a badge.
 */

export const TRIGGER_TYPES = ['comment', 'dm', 'story_reply', 'mention'] as const;
export type TriggerType = (typeof TRIGGER_TYPES)[number];

export type TriggerSpec = {
  id: TriggerType;
  label: string;
  /** One word, for the filter chips. */
  short: string;
  blurb: string;
  /** What Instagram needs before this can fire. Null when nothing extra. */
  requires: string | null;
  /** Which preview surface shows this trigger. */
  surface: 'comment' | 'dm';
};

export const TRIGGERS: TriggerSpec[] = [
  {
    id: 'comment',
    short: 'Comment',
    label: 'Comment on a post or reel',
    blurb: 'Someone comments your keyword. The reply is sent privately to their inbox.',
    requires: null,
    surface: 'comment',
  },
  {
    id: 'dm',
    short: 'DM',
    label: 'Keyword in a DM',
    blurb: 'Someone sends you the keyword in a direct message.',
    requires: 'instagram_business_manage_messages on the token',
    surface: 'dm',
  },
  {
    id: 'story_reply',
    short: 'Story',
    label: 'Story reply',
    blurb: 'Someone replies to your story with the keyword.',
    requires: 'instagram_business_manage_messages on the token',
    surface: 'dm',
  },
  {
    id: 'mention',
    short: 'Mention',
    label: 'Story mention',
    blurb: 'Someone mentions you in their story. Send them an automatic thank-you.',
    requires: 'instagram_business_manage_messages on the token',
    surface: 'dm',
  },
];

export const TARGET_MODES = ['all', 'specific', 'next'] as const;
export type TargetMode = (typeof TARGET_MODES)[number];

export type TargetSpec = { id: TargetMode; label: string; blurb: string };

export const TARGETS: TargetSpec[] = [
  {
    id: 'all',
    label: 'Every recent post',
    blurb: 'Your 15 most recent posts and reels. New posts are included as you publish.',
  },
  {
    id: 'specific',
    label: 'Chosen posts',
    blurb: 'Only the posts and reels you select.',
  },
  {
    id: 'next',
    label: 'The next thing you publish',
    blurb: 'Applies to the first post you publish after saving this automation.',
  },
];

export const MATCH_TYPES = ['contains', 'exact', 'any'] as const;
export type MatchType = (typeof MATCH_TYPES)[number];

/** The editable shape of an automation, shared by the form and the API. */
export type AutomationDraft = {
  name: string;
  triggerType: TriggerType;
  targetMode: TargetMode;
  mediaIds: string[];
  keywords: string[];
  matchType: MatchType;
  openingEnabled: boolean;
  openingText: string;
  openingButton: string;
  dmText: string;
  dmVariants: string[];
  link: string;
  requireFollow: boolean;
  followPrompt: string;
  publicReply: string;
  followUpEnabled: boolean;
  followUpText: string;
  followUpHours: number;
  dailyCap: number;
};

export const EMPTY_DRAFT: AutomationDraft = {
  name: '',
  triggerType: 'comment',
  targetMode: 'all',
  mediaIds: [],
  keywords: [],
  matchType: 'contains',
  openingEnabled: true,
  openingText: 'Thanks for your comment! Tap the button below and I will send you the link.',
  openingButton: 'Send me the link',
  dmText: '',
  dmVariants: [],
  link: '',
  requireFollow: false,
  followPrompt: 'Please follow the account first, then tap the button again to get the link.',
  publicReply: 'Sent! Check your DMs.',
  followUpEnabled: false,
  followUpText: 'Did you get a chance to open the link? Reply here if you have any questions.',
  followUpHours: 24,
  dailyCap: 50,
};

/** How many messages this rule will actually send per matched comment. */
export function sequenceLength(draft: Pick<AutomationDraft, 'openingEnabled' | 'requireFollow' | 'followUpEnabled'>) {
  return 1 + (draft.openingEnabled ? 1 : 0) + (draft.requireFollow ? 1 : 0) + (draft.followUpEnabled ? 1 : 0);
}
