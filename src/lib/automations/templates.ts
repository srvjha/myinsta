/**
 * Comment-to-DM presets.
 *
 * The shape every one of these follows, because it is the shape that works:
 *   1. The caption asks for ONE keyword, in caps.
 *   2. A public reply under the comment, so everyone else sees it worked and
 *      comments too. This is the part most people skip, and it is the part
 *      that turns one keyword comment into twenty.
 *   3. A DM carrying the actual thing, opening with context rather than the
 *      link — a bare URL from an account you just met reads as spam.
 *
 * Instagram permits one private reply per comment, within 7 days.
 */
export type DmTemplate = {
  id: string;
  name: string;
  /** What this is for, in the creator's terms. */
  purpose: string;
  keyword: string;
  /** Goes in the caption. The keyword must appear in caps. */
  captionLine: string;
  publicReply: string;
  dmText: string;
  /** True when the template expects a link appended. */
  needsLink: boolean;
};

export const DM_TEMPLATES: DmTemplate[] = [
  {
    id: 'resource-drop',
    name: 'Resource drop',
    purpose: 'A diagram, cheatsheet or PDF you promised in the reel.',
    keyword: 'DNS',
    captionLine: 'Comment "DNS" and I will send you the full workflow diagram.',
    publicReply: 'Sent! Check your DMs.',
    dmText:
      'Here is the complete DNS workflow diagram from the reel.\n\n' +
      'If any step is unclear, reply here and I will explain it.',
    needsLink: true,
  },
  {
    id: 'repo-list',
    name: 'Repo or blog list',
    purpose: 'The "5 GitHub repos every dev should know" style list.',
    keyword: 'REPOS',
    captionLine: 'Comment "REPOS" and I will DM you the list.',
    publicReply: 'Sent! Check your DMs.',
    dmText:
      'Here is the list from the reel: all five repos, with what each one is good for.\n\n' +
      'Star the ones you plan to use.',
    needsLink: true,
  },
  {
    id: 'interview-prep',
    name: 'Interview prep',
    purpose: 'System design or interview material, aimed at the prep audience.',
    keyword: 'PREP',
    captionLine: 'Comment "PREP" for the system design checklist.',
    publicReply: 'Sent! Check your DMs.',
    dmText:
      'Here is the system design checklist I use before interviews.\n\n' +
      'The first five topics come up most often, so start with those.',
    needsLink: true,
  },
  {
    id: 'series-next',
    name: 'Next part of a series',
    purpose: 'Pull people to part two instead of hoping they scroll back.',
    keyword: 'PART2',
    captionLine: 'Comment "PART2" and I will send you the next one.',
    publicReply: 'Sent! Check your DMs.',
    dmText:
      'Here is part 2, where the actual fix is explained.',
    needsLink: true,
  },
  {
    id: 'code-sample',
    name: 'Code sample',
    purpose: 'Working code for something you explained conceptually.',
    keyword: 'CODE',
    captionLine: 'Comment "CODE" for the working implementation.',
    publicReply: 'Sent! Check your DMs.',
    dmText:
      'Here is the working code for what I explained, with comments on the parts that usually break.\n\n' +
      'Clone it and run it as-is.',
    needsLink: true,
  },
  {
    id: 'question-open',
    name: 'Open the conversation',
    purpose: 'No asset to send. Starts a DM thread, which is what drives profile visits.',
    keyword: 'HELP',
    captionLine: 'Stuck on this? Comment "HELP" and I will reply personally.',
    publicReply: 'Sent you a DM!',
    dmText:
      'Where exactly are you stuck? Tell me the details and I will give you a specific answer.',
    needsLink: false,
  },
];

export function getTemplate(id: string): DmTemplate | undefined {
  return DM_TEMPLATES.find((t) => t.id === id);
}
