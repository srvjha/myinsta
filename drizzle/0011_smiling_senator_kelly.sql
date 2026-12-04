CREATE TABLE "ig_webhook_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"field" text,
	"payload" jsonb NOT NULL,
	"status" text DEFAULT 'received' NOT NULL,
	"summary" text,
	"error" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "ig_webhook_events_received_idx" ON "ig_webhook_events" USING btree ("received_at");