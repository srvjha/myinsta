CREATE TABLE "dm_automations" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"media_id" text,
	"keyword" text NOT NULL,
	"match_type" text DEFAULT 'contains' NOT NULL,
	"dm_text" text NOT NULL,
	"link" text,
	"public_reply" text,
	"active" boolean DEFAULT false NOT NULL,
	"dry_run" boolean DEFAULT true NOT NULL,
	"daily_cap" integer DEFAULT 50 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "dm_sends" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"automation_id" bigint,
	"comment_id" text NOT NULL,
	"media_id" text,
	"commenter_username" text,
	"comment_text" text,
	"status" text NOT NULL,
	"error" text,
	"public_replied" boolean DEFAULT false,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "dm_automations" ADD CONSTRAINT "dm_automations_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dm_sends" ADD CONSTRAINT "dm_sends_automation_id_dm_automations_id_fk" FOREIGN KEY ("automation_id") REFERENCES "public"."dm_automations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dm_automations_active_idx" ON "dm_automations" USING btree ("active");--> statement-breakpoint
CREATE UNIQUE INDEX "dm_sends_comment_uq" ON "dm_sends" USING btree ("comment_id");--> statement-breakpoint
CREATE INDEX "dm_sends_created_idx" ON "dm_sends" USING btree ("created_at");