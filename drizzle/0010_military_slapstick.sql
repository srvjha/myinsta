ALTER TABLE "dm_automations" ADD COLUMN "trigger_type" text DEFAULT 'comment' NOT NULL;--> statement-breakpoint
ALTER TABLE "dm_automations" ADD COLUMN "target_mode" text DEFAULT 'all' NOT NULL;--> statement-breakpoint
ALTER TABLE "dm_automations" ADD COLUMN "media_ids" jsonb;--> statement-breakpoint
ALTER TABLE "dm_automations" ADD COLUMN "keywords" jsonb;--> statement-breakpoint
ALTER TABLE "dm_automations" ADD COLUMN "dm_variants" jsonb;--> statement-breakpoint
ALTER TABLE "dm_automations" ADD COLUMN "opening_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "dm_automations" ADD COLUMN "opening_text" text;--> statement-breakpoint
ALTER TABLE "dm_automations" ADD COLUMN "opening_button" text DEFAULT 'Send me the link';--> statement-breakpoint
ALTER TABLE "dm_automations" ADD COLUMN "require_follow" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "dm_automations" ADD COLUMN "follow_prompt" text;--> statement-breakpoint
ALTER TABLE "dm_automations" ADD COLUMN "follow_up_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "dm_automations" ADD COLUMN "follow_up_text" text;--> statement-breakpoint
ALTER TABLE "dm_automations" ADD COLUMN "follow_up_hours" integer DEFAULT 24 NOT NULL;--> statement-breakpoint
ALTER TABLE "dm_sends" ADD COLUMN "stage" text DEFAULT 'dm' NOT NULL;--> statement-breakpoint
ALTER TABLE "dm_sends" ADD COLUMN "igsid" text;--> statement-breakpoint
ALTER TABLE "dm_sends" ADD COLUMN "tapped_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "dm_sends" ADD COLUMN "replied_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "dm_sends" ADD COLUMN "followed_up_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "dm_sends_automation_idx" ON "dm_sends" USING btree ("automation_id");--> statement-breakpoint
CREATE INDEX "dm_sends_igsid_idx" ON "dm_sends" USING btree ("igsid");