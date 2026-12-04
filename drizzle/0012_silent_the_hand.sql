CREATE TABLE "editor_projects" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text DEFAULT 'Untitled reel' NOT NULL,
	"state" jsonb NOT NULL,
	"export_status" text DEFAULT 'idle' NOT NULL,
	"export_progress" integer DEFAULT 0 NOT NULL,
	"export_error" text,
	"export_bytes" bigint,
	"exported_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "editor_projects_updated_idx" ON "editor_projects" USING btree ("updated_at");