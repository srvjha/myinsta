ALTER TABLE "scheduled_posts" ADD COLUMN "cover_path" text;--> statement-breakpoint
ALTER TABLE "scheduled_posts" ADD COLUMN "cover_url" text;--> statement-breakpoint
ALTER TABLE "scheduled_posts" ADD COLUMN "public_token" text;--> statement-breakpoint
CREATE UNIQUE INDEX "scheduled_posts_public_token_idx" ON "scheduled_posts" USING btree ("public_token");