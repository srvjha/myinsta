import {
  bigint,
  bigserial,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

/* ------------------------------------------------------------------ *
 * Canonical post record, written once, updated only on caption edits.
 * ------------------------------------------------------------------ */
export const media = pgTable('media', {
  id: text('id').primaryKey(),
  mediaType: text('media_type'),
  mediaProductType: text('media_product_type'),
  caption: text('caption'),
  permalink: text('permalink'),
  thumbnailUrl: text('thumbnail_url'),
  durationSeconds: numeric('duration_seconds'),
  publishedAt: timestamp('published_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

/* ------------------------------------------------------------------ *
 * Time series. This is the point of the whole app.
 * ------------------------------------------------------------------ */
export const mediaSnapshots = pgTable(
  'media_snapshots',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    mediaId: text('media_id').references(() => media.id, { onDelete: 'cascade' }),
    capturedAt: timestamp('captured_at', { withTimezone: true }).notNull(),
    hoursSincePost: numeric('hours_since_post').notNull(),
    views: integer('views'),
    reach: integer('reach'),
    likes: integer('likes'),
    comments: integer('comments'),
    shares: integer('shares'),
    saved: integer('saved'),
    reposts: integer('reposts'),
    totalInteractions: integer('total_interactions'),
    /** 0..1. The API returns a percentage; it is normalised on ingest. */
    skipRate: numeric('skip_rate'),
    /** ALREADY divided by 1000. The API returns milliseconds. */
    avgWatchTimeS: numeric('avg_watch_time_s'),
    totalWatchTimeS: numeric('total_watch_time_s'),
  },
  (t) => [
    uniqueIndex('media_snapshots_media_captured_uq').on(t.mediaId, t.capturedAt),
    index('media_snapshots_media_hours_idx').on(t.mediaId, t.hoursSincePost),
  ],
);

export const accountSnapshots = pgTable(
  'account_snapshots',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    capturedAt: timestamp('captured_at', { withTimezone: true }).notNull(),
    followerCount: integer('follower_count'),
    reach: integer('reach'),
    views: integer('views'),
    accountsEngaged: integer('accounts_engaged'),
    totalInteractions: integer('total_interactions'),
    profileLinksTaps: integer('profile_links_taps'),
    /**
     * 'api' for collected rows, 'seed' for sample data. Without this,
     * `db:seed --clear` cannot remove seeded rows — they carry no id prefix
     * to match on — and fake numbers keep summing into the funnel.
     */
    source: text('source').default('api').notNull(),
  },
  (t) => [
    uniqueIndex('account_snapshots_captured_uq').on(t.capturedAt),
    index('account_snapshots_source_idx').on(t.source),
  ],
);

/** Manual retention values, entered from the post detail screen. */
export const retentionManual = pgTable('retention_manual', {
  mediaId: text('media_id')
    .primaryKey()
    .references(() => media.id, { onDelete: 'cascade' }),
  pctAt3s: numeric('pct_at_3s'),
  pctAt25: numeric('pct_at_25'),
  pctAt50: numeric('pct_at_50'),
  pctAt75: numeric('pct_at_75'),
  pctAt100: numeric('pct_at_100'),
  dropOffNote: text('drop_off_note'),
  screenshotUrl: text('screenshot_url'),
  enteredAt: timestamp('entered_at', { withTimezone: true }).defaultNow(),
});

/* ------------------------------------------------------------------ *
 * THE MOST IMPORTANT TABLE. The API cannot give you any of this.
 * Without it the analytics layer is correlation without variables.
 * ------------------------------------------------------------------ */
export const experimentTags = pgTable('experiment_tags', {
  mediaId: text('media_id')
    .primaryKey()
    .references(() => media.id, { onDelete: 'cascade' }),
  topicCluster: text('topic_cluster'),
  /** What the post is FOR: explainer, resource-list, roadmap, meme… */
  pillar: text('pillar'),
  topic: text('topic'),
  hookType: text('hook_type'),
  framing: text('framing'),
  format: text('format'),
  seriesName: text('series_name'),
  seriesPart: integer('series_part'),
  ctaType: text('cta_type'),
  languageMix: text('language_mix'),
  hasOnScreenText: boolean('has_on_screen_text'),
  firstFrameStyle: text('first_frame_style'),
  audienceTarget: text('audience_target'),
  hypothesis: text('hypothesis'),
  /** The ONE thing different from the previous post. */
  variableChanged: text('variable_changed'),
  notes: text('notes'),
  /**
   * 'manual' or 'inferred'. Inferred rows were guessed from the caption and
   * need a human pass — a wrong tag is worse than a missing one, because it
   * silently corrupts a comparison group instead of being excluded from it.
   */
  source: text('source').default('manual').notNull(),
  analysedAt: timestamp('analysed_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

/* ------------------------------------------------------------------ *
 * Generated assets and their lineage.
 * ------------------------------------------------------------------ */
export const ideas = pgTable('ideas', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  topic: text('topic').notNull(),
  topicCluster: text('topic_cluster'),
  pillar: text('pillar'),
  rationale: text('rationale'),
  evidenceMetric: text('evidence_metric'),
  seriesName: text('series_name'),
  seriesPart: integer('series_part'),
  framing: text('framing'),
  /** 0..1. Must be presented as a guess, never as a forecast. */
  predictedFit: numeric('predicted_fit'),
  status: text('status').default('backlog'),
  sortOrder: integer('sort_order').default(0),
  isRepeat: boolean('is_repeat').default(false),
  linkedMediaId: text('linked_media_id').references(() => media.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const scripts = pgTable('scripts', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  ideaId: bigint('idea_id', { mode: 'number' }).references(() => ideas.id, { onDelete: 'cascade' }),
  version: integer('version').default(1),
  /** Array of 8-10 hook lines with hook_type and skip-risk guess. */
  hookVariants: jsonb('hook_variants'),
  chosenHook: text('chosen_hook'),
  body: text('body'),
  shareTrigger: text('share_trigger'),
  loopLine: text('loop_line'),
  targetDurationS: integer('target_duration_s'),
  modelUsed: text('model_used'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const assets = pgTable(
  'assets',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ideaId: bigint('idea_id', { mode: 'number' }).references(() => ideas.id, {
      onDelete: 'set null',
    }),
    /** cover | carousel-slide | background | kit */
    kind: text('kind'),
    slideIndex: integer('slide_index'),
    /** satori | fal */
    renderer: text('renderer'),
    prompt: text('prompt'),
    promptHash: text('prompt_hash'),
    storageUrl: text('storage_url'),
    /** Kit only: the concept this asset depicts, e.g. "database-cylinder". */
    concept: text('concept'),
    approved: boolean('approved').default(false),
    meta: jsonb('meta'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (t) => [index('assets_prompt_hash_idx').on(t.promptHash), index('assets_kind_idx').on(t.kind)],
);

export const aiReports = pgTable('ai_reports', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  periodStart: date('period_start'),
  periodEnd: date('period_end'),
  sampleSize: integer('sample_size'),
  /** none | low | moderate */
  confidenceLevel: text('confidence_level'),
  findings: jsonb('findings'),
  /** Exactly what was sent to the model, for audit. */
  rawContext: jsonb('raw_context'),
  modelUsed: text('model_used'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

/* ------------------------------------------------------------------ *
 * Additions beyond section 5 of the brief. See instagram.md §15.
 * ------------------------------------------------------------------ */

/** Long-lived token lives in the DB because the refresh job rewrites it. */
export const igTokens = pgTable('ig_tokens', {
  id: integer('id').primaryKey().default(1),
  accessToken: text('access_token').notNull(),
  igUserId: text('ig_user_id'),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  lastRefreshedAt: timestamp('last_refreshed_at', { withTimezone: true }),
  lastError: text('last_error'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

/** Which metrics this account's API actually returns. Probed, then trusted. */
export const metricCapabilities = pgTable(
  'metric_capabilities',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    /** media:REELS | media:FEED | media:STORY | account */
    scope: text('scope').notNull(),
    metric: text('metric').notNull(),
    supported: boolean('supported').notNull(),
    /**
     * The request shape that actually returned this metric, e.g.
     * 'total_value' or 'period_day'. Meta returns 200 and silently omits
     * metrics asked for with the wrong shape, so the shape has to be
     * remembered alongside the metric.
     */
    variant: text('variant'),
    lastError: text('last_error'),
    lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }).defaultNow(),
  },
  (t) => [uniqueIndex('metric_capabilities_scope_metric_uq').on(t.scope, t.metric)],
);

/** Rolling medians, recomputed by the ingest job so reads stay cheap. */
export const metricBaselines = pgTable(
  'metric_baselines',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    computedAt: timestamp('computed_at', { withTimezone: true }).defaultNow(),
    /** 'all' or a topic_cluster; combined with the duration bucket. */
    cohort: text('cohort').notNull(),
    /** short (<30s) | mid (30-45s) | long (>45s) | unknown */
    durationBucket: text('duration_bucket').notNull(),
    metric: text('metric').notNull(),
    median: numeric('median'),
    p25: numeric('p25'),
    p75: numeric('p75'),
    sampleSize: integer('sample_size'),
  },
  (t) => [
    uniqueIndex('metric_baselines_uq').on(t.cohort, t.durationBucket, t.metric),
  ],
);

/** Follower demographics. Requires >= 100 followers; this account qualifies. */
export const followerDemographics = pgTable(
  'follower_demographics',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    capturedAt: timestamp('captured_at', { withTimezone: true }).notNull(),
    /** city | country | age | gender */
    dimension: text('dimension').notNull(),
    breakdown: jsonb('breakdown'),
  },
  (t) => [uniqueIndex('follower_demographics_uq').on(t.capturedAt, t.dimension)],
);

/** Scoring the AI layer against reality so it cannot drift unchecked. */
export const predictionScores = pgTable('prediction_scores', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  ideaId: bigint('idea_id', { mode: 'number' }).references(() => ideas.id, {
    onDelete: 'cascade',
  }),
  mediaId: text('media_id').references(() => media.id, { onDelete: 'cascade' }),
  predictedFit: numeric('predicted_fit'),
  /** Percentile of this post's sends_per_reach within its cohort, 0..1. */
  actualPercentile: numeric('actual_percentile'),
  absError: numeric('abs_error'),
  scoredAt: timestamp('scored_at', { withTimezone: true }).defaultNow(),
});

/** Visible fal.ai spend counter. Not a hard cap, just impossible to ignore. */
export const falUsage = pgTable('fal_usage', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  model: text('model'),
  promptHash: text('prompt_hash'),
  imageCount: integer('image_count').default(1),
  cached: boolean('cached').default(false),
  estimatedCredits: numeric('estimated_credits'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

/** Ingest observability. Silent partial ingests are how tools like this rot. */
export const ingestRuns = pgTable('ingest_runs', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  trigger: text('trigger'),
  mediaConsidered: integer('media_considered'),
  mediaSnapshotted: integer('media_snapshotted'),
  accountSnapshotted: boolean('account_snapshotted').default(false),
  nullMetricCount: integer('null_metric_count'),
  errors: jsonb('errors'),
  ok: boolean('ok').default(true),
});

/** Voice profile, tone rules, banned phrases, style suffix, feature toggles. */
export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

/* ------------------------------------------------------------------ *
 * Comment-to-DM automation.
 *
 * The account's captions already say "Comment DNS to get the diagram", and
 * answering those by hand is the manual work this replaces. A DM exchange is
 * also one of the few things that reliably drives a profile visit, which is
 * the diagnosed bottleneck.
 * ------------------------------------------------------------------ */
export const dmAutomations = pgTable(
  'dm_automations',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    name: text('name').notNull(),
    /**
     * comment | dm | story_reply | mention
     *
     * Only `comment` can be answered from polling alone. The other three
     * arrive as messages in a conversation, so they need the messaging scope
     * and a mailbox poll; the runner says so rather than failing quietly.
     */
    triggerType: text('trigger_type').default('comment').notNull(),
    /** all | specific | next — which posts the rule watches. */
    targetMode: text('target_mode').default('all').notNull(),
    /** Null means every post. Otherwise scoped to one media id. */
    mediaId: text('media_id').references(() => media.id, { onDelete: 'cascade' }),
    /** Several posts can share one rule; `mediaId` holds the first. */
    mediaIds: jsonb('media_ids').$type<string[]>(),
    keyword: text('keyword').notNull(),
    /** Any of these fires the rule. `keyword` holds the first, for display. */
    keywords: jsonb('keywords').$type<string[]>(),
    /** contains | exact | any */
    matchType: text('match_type').default('contains').notNull(),
    /** The DM body. A link, if any, is appended. */
    dmText: text('dm_text').notNull(),
    /**
     * Alternate phrasings of the same DM, rotated per send. Instagram treats
     * an identical message to many accounts as the spam signal it is.
     */
    dmVariants: jsonb('dm_variants').$type<string[]>(),
    link: text('link'),
    /**
     * Gate the link behind a tap: send this first with a quick-reply button,
     * and deliver the real message only when they press it. A tap is an
     * explicit opt-in, which is what keeps the account out of trouble.
     */
    openingEnabled: boolean('opening_enabled').default(false).notNull(),
    openingText: text('opening_text'),
    openingButton: text('opening_button').default('Send me the link'),
    /** Require a follow before the link is delivered. */
    requireFollow: boolean('require_follow').default(false).notNull(),
    followPrompt: text('follow_prompt'),
    /** A second DM if they never replied, sent `followUpHours` later. */
    followUpEnabled: boolean('follow_up_enabled').default(false).notNull(),
    followUpText: text('follow_up_text'),
    followUpHours: integer('follow_up_hours').default(24).notNull(),
    /** Optional public reply under the comment, so others see it worked. */
    publicReply: text('public_reply'),
    /**
     * Off by default, deliberately. An automation that starts messaging real
     * people the moment it is saved is the wrong default.
     */
    active: boolean('active').default(false).notNull(),
    /** Match and log, but send nothing. The safe way to verify a keyword. */
    dryRun: boolean('dry_run').default(true).notNull(),
    /** Stop runaway sends; counted per UTC day. */
    dailyCap: integer('daily_cap').default(50).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (t) => [index('dm_automations_active_idx').on(t.active)],
);

/**
 * One row per comment considered. The unique constraint on comment_id is what
 * guarantees a person is never messaged twice for the same comment, even if
 * the poller runs concurrently or a send half-fails.
 */
export const dmSends = pgTable(
  'dm_sends',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    automationId: bigint('automation_id', { mode: 'number' }).references(() => dmAutomations.id, {
      onDelete: 'cascade',
    }),
    commentId: text('comment_id').notNull(),
    mediaId: text('media_id'),
    commenterUsername: text('commenter_username'),
    commentText: text('comment_text'),
    /** sent | dry-run | failed | skipped-cap | skipped-window */
    status: text('status').notNull(),
    /** opening | dm | follow-up — which message of the sequence went out. */
    stage: text('stage').default('dm').notNull(),
    /** The messaging-scoped id of the person, needed to send anything after
     * the private reply. Only known once they answer. */
    igsid: text('igsid'),
    /** They pressed the quick-reply button. */
    tappedAt: timestamp('tapped_at', { withTimezone: true }),
    /** They wrote back in their own words. */
    repliedAt: timestamp('replied_at', { withTimezone: true }),
    followedUpAt: timestamp('followed_up_at', { withTimezone: true }),
    error: text('error'),
    publicReplied: boolean('public_replied').default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (t) => [
    uniqueIndex('dm_sends_comment_uq').on(t.commentId),
    index('dm_sends_created_idx').on(t.createdAt),
    index('dm_sends_automation_idx').on(t.automationId),
    index('dm_sends_igsid_idx').on(t.igsid),
    // The tap/reply join falls back to the commenter's handle.
    index('dm_sends_username_idx').on(t.commenterUsername),
  ],
);

/**
 * Every webhook delivery Meta makes, stored before it is acted on.
 *
 * Meta keeps no history and retries for 36 hours on anything it thinks went
 * unanswered, so the raw payload is the only record of what arrived. It also
 * drives the "last webhook received" line in the Automations UI. Pruned to
 * two weeks by the automations cron.
 */
export const igWebhookEvents = pgTable(
  'ig_webhook_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    /** comments | messages | messaging_postbacks | … — the first one in the batch. */
    field: text('field'),
    payload: jsonb('payload').notNull(),
    /** received | processed | ignored | failed */
    status: text('status').default('received').notNull(),
    /** One line per change: what the runner did with it. */
    summary: text('summary'),
    error: text('error'),
    receivedAt: timestamp('received_at', { withTimezone: true }).defaultNow().notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (t) => [index('ig_webhook_events_received_idx').on(t.receivedAt)],
);

/* ------------------------------------------------------------------ *
 * Caption burner. Local-only: video encoding needs ffmpeg and more than
 * 60 seconds, neither of which a serverless function has.
 * ------------------------------------------------------------------ */
export const captionJobs = pgTable(
  'caption_jobs',
  {
    id: text('id').primaryKey(),
    originalName: text('original_name'),
    /** uploaded | transcribing | transcribed | rendering | done | failed */
    status: text('status').default('uploaded').notNull(),
    styleId: text('style_id').default('bold-pop').notNull(),
    /** auto | latin | devanagari — how Hindi speech is written out. */
    script: text('script').default('latin').notNull(),
    width: integer('width'),
    height: integer('height'),
    fps: numeric('fps'),
    durationSeconds: numeric('duration_seconds'),
    sourceBytes: bigint('source_bytes', { mode: 'number' }),
    outputBytes: bigint('output_bytes', { mode: 'number' }),
    /** Word-level transcript with timings, editable before rendering. */
    words: jsonb('words'),
    cues: jsonb('cues'),
    transcriptText: text('transcript_text'),
    detectedLanguage: text('detected_language'),
    modelUsed: text('model_used'),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (t) => [index('caption_jobs_status_idx').on(t.status)],
);

export type CaptionJob = typeof captionJobs.$inferSelect;

/* ------------------------------------------------------------------ *
 * Publishing queue.
 *
 * Meta has no scheduling API — you publish now or not at all — so the queue
 * lives here and a cron fires each post at its time. The video (and cover)
 * have to be at a public HTTPS URL because Meta fetches them rather than
 * accepting an upload: this server's /api/media/public route when APP_URL is
 * public https, fal's storage otherwise.
 * ------------------------------------------------------------------ */
export const scheduledPosts = pgTable(
  'scheduled_posts',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    /** The uploaded reel this publishes. */
    captionJobId: text('caption_job_id').references(() => captionJobs.id, { onDelete: 'set null' }),
    caption: text('caption').notNull(),
    hashtags: jsonb('hashtags'),
    /** Null means draft — nothing fires until a time is set. */
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }),
    /** draft | scheduled | uploading | processing | published | failed | cancelled */
    status: text('status').default('draft').notNull(),
    /** Public URL Meta pulls the video from. */
    videoUrl: text('video_url'),
    /**
     * Optional Reels cover: a file name inside the job's .media dir
     * (`cover-<hex>.jpg`), validated on the way in. Null means Instagram
     * picks a frame.
     */
    coverPath: text('cover_path'),
    /** Public URL Meta pulls the cover from, cached like video_url. */
    coverUrl: text('cover_url'),
    /**
     * Random, unguessable id for /api/media/public/<token>.* — the only way
     * that public route finds a file. Minted on first publish attempt.
     */
    publicToken: text('public_token'),
    /** Meta's container id, between creation and publish. */
    containerId: text('container_id'),
    /** The resulting post, once live. */
    publishedMediaId: text('published_media_id'),
    permalink: text('permalink'),
    /** Comment keyword to wire an auto-DM to, if the caption asks for one. */
    commentKeyword: text('comment_keyword'),
    shareToFeed: boolean('share_to_feed').default(true).notNull(),
    attempts: integer('attempts').default(0).notNull(),
    error: text('error'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (t) => [
    index('scheduled_posts_status_idx').on(t.status),
    index('scheduled_posts_due_idx').on(t.scheduledFor),
    uniqueIndex('scheduled_posts_public_token_idx').on(t.publicToken),
  ],
);

export type ScheduledPost = typeof scheduledPosts.$inferSelect;

/**
 * Brand assets: the creator's own photos, and the styled variants generated
 * from them. A carousel with the creator's face in it converts differently
 * from a text card, which is why every reference design puts one there.
 */
export const brandAssets = pgTable(
  'brand_assets',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    /** portrait | cutout | styled */
    kind: text('kind').notNull(),
    /** For a styled variant, which theme produced it. */
    theme: text('theme'),
    /** Local path or remote URL. */
    url: text('url').notNull(),
    /** The portrait a styled variant was derived from. */
    sourceId: bigint('source_id', { mode: 'number' }),
    label: text('label'),
    isDefault: boolean('is_default').default(false).notNull(),
    meta: jsonb('meta'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (t) => [index('brand_assets_kind_idx').on(t.kind), index('brand_assets_theme_idx').on(t.theme)],
);

export type BrandAsset = typeof brandAssets.$inferSelect;

export type Media = typeof media.$inferSelect;
export type MediaSnapshot = typeof mediaSnapshots.$inferSelect;
export type AccountSnapshot = typeof accountSnapshots.$inferSelect;
export type ExperimentTag = typeof experimentTags.$inferSelect;
export type Idea = typeof ideas.$inferSelect;
export type Script = typeof scripts.$inferSelect;
export type Asset = typeof assets.$inferSelect;
export type AiReport = typeof aiReports.$inferSelect;
export type MetricBaseline = typeof metricBaselines.$inferSelect;
export type RetentionManual = typeof retentionManual.$inferSelect;
export type DmAutomation = typeof dmAutomations.$inferSelect;
export type DmSend = typeof dmSends.$inferSelect;
export type IgWebhookEvent = typeof igWebhookEvents.$inferSelect;

