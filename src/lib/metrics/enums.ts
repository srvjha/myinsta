/**
 * Every experiment_tags enum field. Dropdowns, not free text — the tagging
 * queue has to take under 30 seconds per post, and free text makes the
 * comparison groups unmatchable later.
 */
export const TOPIC_CLUSTERS = [
  'networking',
  'databases',
  'distsys',
  // Added after tagging the first 26 posts: auth and supply-chain security
  // were two of the best performers and had nowhere to live, so they were
  // being forced into 'networking' and distorting that cluster's numbers.
  'security',
  // Monorepos, package managers, build tooling — explainers about the
  // toolchain rather than about a system.
  'tooling',
  'ai-llm',
  'career',
  'personal',
] as const;

/**
 * What a post is FOR — a different axis from what it is about.
 *
 * The account's plan is a deliberate mix: explainers earn the follow,
 * resource lists earn the save, memes buy the reach that gets a stranger to
 * the profile in the first place. Tracking the mix is the only way to tell
 * whether the balance is working.
 */
export const PILLARS = [
  'explainer',
  'resource-list',
  'roadmap',
  'meme',
  'news-reactive',
  'launch',
] as const;

export const PILLAR_LABELS: Record<(typeof PILLARS)[number], string> = {
  explainer: 'Explainer',
  'resource-list': 'Resource List',
  roadmap: 'Roadmap / Career',
  meme: 'Funny Technical',
  'news-reactive': 'News Reactive',
  launch: 'Launch / Promo',
};

export const PILLAR_HINTS: Record<(typeof PILLARS)[number], string> = {
  explainer: 'How something actually works. The core of the account.',
  'resource-list': 'Blogs, repos, tools worth knowing. Earns saves.',
  roadmap: 'What to learn next, how to prepare. Earns follows.',
  meme: 'Funny and technical. Buys reach, rarely converts on its own.',
  'news-reactive': 'Something that just happened. Short shelf life.',
  launch: 'Own product or project. Keep out of topic comparisons.',
};

export type Pillar = (typeof PILLARS)[number];

export const HOOK_TYPES = [
  'question',
  'wrong-assumption',
  'comparison',
  'failure-story',
  'stat',
  'pattern-interrupt',
] as const;

export const FRAMINGS = [
  'single-concept',
  'x-vs-y',
  'how-it-works',
  'why-it-exists',
  'interview-question',
] as const;

export const FORMATS = [
  'talking-head',
  'screen-record',
  'animated-diagram',
  'meme',
  'b-roll',
  // Non-reel posts are a different format entirely, and the brief calls them
  // out as the account's unexploited conversion surface.
  'carousel',
] as const;

export const CTA_TYPES = ['none', 'save', 'follow', 'share', 'series-tease', 'question'] as const;

export const LANGUAGE_MIXES = ['hinglish-heavy', 'hinglish-light', 'english'] as const;

export const FIRST_FRAME_STYLES = ['face', 'text-card', 'diagram', 'motion'] as const;

export const AUDIENCE_TARGETS = ['interview-prep', 'beginner', 'intermediate'] as const;

export const IDEA_STATUSES = ['backlog', 'scripted', 'recorded', 'published', 'killed'] as const;

export type TopicCluster = (typeof TOPIC_CLUSTERS)[number];
export type HookType = (typeof HOOK_TYPES)[number];
export type Framing = (typeof FRAMINGS)[number];
export type Format = (typeof FORMATS)[number];
export type CtaType = (typeof CTA_TYPES)[number];
export type LanguageMix = (typeof LANGUAGE_MIXES)[number];
export type FirstFrameStyle = (typeof FIRST_FRAME_STYLES)[number];
export type AudienceTarget = (typeof AUDIENCE_TARGETS)[number];
export type IdeaStatus = (typeof IDEA_STATUSES)[number];

/** Field order drives the keyboard-driven tagging form. */
export const TAG_FIELDS = [
  { key: 'topicCluster', label: 'Topic Cluster', options: TOPIC_CLUSTERS, required: true },
  { key: 'pillar', label: 'Pillar', options: PILLARS, required: true },
  { key: 'hookType', label: 'Hook Type', options: HOOK_TYPES, required: true },
  { key: 'framing', label: 'Framing', options: FRAMINGS, required: true },
  { key: 'format', label: 'Format', options: FORMATS, required: true },
  { key: 'ctaType', label: 'CTA Type', options: CTA_TYPES, required: true },
  { key: 'languageMix', label: 'Language Mix', options: LANGUAGE_MIXES, required: true },
  { key: 'firstFrameStyle', label: 'First Frame', options: FIRST_FRAME_STYLES, required: true },
  { key: 'audienceTarget', label: 'Audience', options: AUDIENCE_TARGETS, required: true },
] as const;

export type TagFieldKey = (typeof TAG_FIELDS)[number]['key'];
