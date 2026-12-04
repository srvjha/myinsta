CREATE TABLE "brand_assets" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"theme" text,
	"url" text NOT NULL,
	"source_id" bigint,
	"label" text,
	"is_default" boolean DEFAULT false NOT NULL,
	"meta" jsonb,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "brand_assets_kind_idx" ON "brand_assets" USING btree ("kind");--> statement-breakpoint
CREATE INDEX "brand_assets_theme_idx" ON "brand_assets" USING btree ("theme");