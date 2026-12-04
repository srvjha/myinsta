ALTER TABLE "account_snapshots" ADD COLUMN "source" text DEFAULT 'api' NOT NULL;--> statement-breakpoint
CREATE INDEX "account_snapshots_source_idx" ON "account_snapshots" USING btree ("source");