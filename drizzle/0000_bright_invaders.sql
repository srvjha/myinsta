CREATE TABLE "account_snapshots" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"captured_at" timestamp with time zone NOT NULL,
	"follower_count" integer,
	"reach" integer,
	"views" integer,
	"accounts_engaged" integer,
	"total_interactions" integer,
	"profile_links_taps" integer
);
--> statement-breakpoint
CREATE TABLE "ai_reports" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"period_start" date,
	"period_end" date,
	"sample_size" integer,
	"confidence_level" text,
	"findings" jsonb,
	"raw_context" jsonb,
	"model_used" text,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "assets" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"idea_id" bigint,
	"kind" text,
	"slide_index" integer,
	"renderer" text,
	"prompt" text,
	"prompt_hash" text,
	"storage_url" text,
	"concept" text,
	"approved" boolean DEFAULT false,
	"meta" jsonb,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "experiment_tags" (
	"media_id" text PRIMARY KEY NOT NULL,
	"topic_cluster" text,
	"topic" text,
	"hook_type" text,
	"framing" text,
	"format" text,
	"series_name" text,
	"series_part" integer,
	"cta_type" text,
	"language_mix" text,
	"has_on_screen_text" boolean,
	"first_frame_style" text,
	"audience_target" text,
	"hypothesis" text,
	"variable_changed" text,
	"notes" text,
	"analysed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "fal_usage" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"model" text,
	"prompt_hash" text,
	"image_count" integer DEFAULT 1,
	"cached" boolean DEFAULT false,
	"estimated_credits" numeric,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "follower_demographics" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"captured_at" timestamp with time zone NOT NULL,
	"dimension" text NOT NULL,
	"breakdown" jsonb
);
--> statement-breakpoint
CREATE TABLE "ideas" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"topic" text NOT NULL,
	"topic_cluster" text,
	"rationale" text,
	"evidence_metric" text,
	"series_name" text,
	"series_part" integer,
	"framing" text,
	"predicted_fit" numeric,
	"status" text DEFAULT 'backlog',
	"sort_order" integer DEFAULT 0,
	"is_repeat" boolean DEFAULT false,
	"linked_media_id" text,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "ig_tokens" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"access_token" text NOT NULL,
	"ig_user_id" text,
	"expires_at" timestamp with time zone,
	"last_refreshed_at" timestamp with time zone,
	"last_error" text,
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "ingest_runs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone DEFAULT now(),
	"finished_at" timestamp with time zone,
	"trigger" text,
	"media_considered" integer,
	"media_snapshotted" integer,
	"account_snapshotted" boolean DEFAULT false,
	"null_metric_count" integer,
	"errors" jsonb,
	"ok" boolean DEFAULT true
);
--> statement-breakpoint
CREATE TABLE "media" (
	"id" text PRIMARY KEY NOT NULL,
	"media_type" text,
	"media_product_type" text,
	"caption" text,
	"permalink" text,
	"thumbnail_url" text,
	"duration_seconds" numeric,
	"published_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "media_snapshots" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"media_id" text,
	"captured_at" timestamp with time zone NOT NULL,
	"hours_since_post" numeric NOT NULL,
	"views" integer,
	"reach" integer,
	"likes" integer,
	"comments" integer,
	"shares" integer,
	"saved" integer,
	"reposts" integer,
	"total_interactions" integer,
	"skip_rate" numeric,
	"avg_watch_time_s" numeric,
	"total_watch_time_s" numeric
);
--> statement-breakpoint
CREATE TABLE "metric_baselines" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now(),
	"cohort" text NOT NULL,
	"duration_bucket" text NOT NULL,
	"metric" text NOT NULL,
	"median" numeric,
	"p25" numeric,
	"p75" numeric,
	"sample_size" integer
);
--> statement-breakpoint
CREATE TABLE "metric_capabilities" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"metric" text NOT NULL,
	"supported" boolean NOT NULL,
	"last_error" text,
	"last_checked_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "prediction_scores" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"idea_id" bigint,
	"media_id" text,
	"predicted_fit" numeric,
	"actual_percentile" numeric,
	"abs_error" numeric,
	"scored_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "retention_manual" (
	"media_id" text PRIMARY KEY NOT NULL,
	"pct_at_3s" numeric,
	"pct_at_25" numeric,
	"pct_at_50" numeric,
	"pct_at_75" numeric,
	"pct_at_100" numeric,
	"drop_off_note" text,
	"screenshot_url" text,
	"entered_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "scripts" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"idea_id" bigint,
	"version" integer DEFAULT 1,
	"hook_variants" jsonb,
	"chosen_hook" text,
	"body" text,
	"share_trigger" text,
	"loop_line" text,
	"target_duration_s" integer,
	"model_used" text,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb,
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_idea_id_ideas_id_fk" FOREIGN KEY ("idea_id") REFERENCES "public"."ideas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "experiment_tags" ADD CONSTRAINT "experiment_tags_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_linked_media_id_media_id_fk" FOREIGN KEY ("linked_media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_snapshots" ADD CONSTRAINT "media_snapshots_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prediction_scores" ADD CONSTRAINT "prediction_scores_idea_id_ideas_id_fk" FOREIGN KEY ("idea_id") REFERENCES "public"."ideas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prediction_scores" ADD CONSTRAINT "prediction_scores_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retention_manual" ADD CONSTRAINT "retention_manual_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scripts" ADD CONSTRAINT "scripts_idea_id_ideas_id_fk" FOREIGN KEY ("idea_id") REFERENCES "public"."ideas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "account_snapshots_captured_uq" ON "account_snapshots" USING btree ("captured_at");--> statement-breakpoint
CREATE INDEX "assets_prompt_hash_idx" ON "assets" USING btree ("prompt_hash");--> statement-breakpoint
CREATE INDEX "assets_kind_idx" ON "assets" USING btree ("kind");--> statement-breakpoint
CREATE UNIQUE INDEX "follower_demographics_uq" ON "follower_demographics" USING btree ("captured_at","dimension");--> statement-breakpoint
CREATE UNIQUE INDEX "media_snapshots_media_captured_uq" ON "media_snapshots" USING btree ("media_id","captured_at");--> statement-breakpoint
CREATE INDEX "media_snapshots_media_hours_idx" ON "media_snapshots" USING btree ("media_id","hours_since_post");--> statement-breakpoint
CREATE UNIQUE INDEX "metric_baselines_uq" ON "metric_baselines" USING btree ("cohort","duration_bucket","metric");--> statement-breakpoint
CREATE UNIQUE INDEX "metric_capabilities_scope_metric_uq" ON "metric_capabilities" USING btree ("scope","metric");