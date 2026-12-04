CREATE TABLE "scheduled_posts" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"caption_job_id" text,
	"caption" text NOT NULL,
	"hashtags" jsonb,
	"scheduled_for" timestamp with time zone,
	"status" text DEFAULT 'draft' NOT NULL,
	"video_url" text,
	"container_id" text,
	"published_media_id" text,
	"permalink" text,
	"comment_keyword" text,
	"share_to_feed" boolean DEFAULT true NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" text,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "scheduled_posts" ADD CONSTRAINT "scheduled_posts_caption_job_id_caption_jobs_id_fk" FOREIGN KEY ("caption_job_id") REFERENCES "public"."caption_jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scheduled_posts_status_idx" ON "scheduled_posts" USING btree ("status");--> statement-breakpoint
CREATE INDEX "scheduled_posts_due_idx" ON "scheduled_posts" USING btree ("scheduled_for");