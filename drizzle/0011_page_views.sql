CREATE TABLE "page_views" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"visitor_hash" varchar(32) NOT NULL,
	"path" varchar(300) NOT NULL,
	"referrer_host" varchar(120),
	"device" varchar(10) NOT NULL
);
--> statement-breakpoint
CREATE INDEX "page_views_created_idx" ON "page_views" USING btree ("created_at");