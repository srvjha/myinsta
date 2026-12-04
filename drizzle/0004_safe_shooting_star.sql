CREATE TABLE "caption_jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"original_name" text,
	"status" text DEFAULT 'uploaded' NOT NULL,
	"style_id" text DEFAULT 'bold-pop' NOT NULL,
	"script" text DEFAULT 'latin' NOT NULL,
	"width" integer,
	"height" integer,
	"fps" numeric,
	"duration_seconds" numeric,
	"source_bytes" bigint,
	"output_bytes" bigint,
	"words" jsonb,
	"cues" jsonb,
	"transcript_text" text,
	"detected_language" text,
	"model_used" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "caption_jobs_status_idx" ON "caption_jobs" USING btree ("status");