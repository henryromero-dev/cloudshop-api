CREATE TABLE "site_content" (
	"key" varchar(80) NOT NULL,
	"lang" char(2) NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(64) DEFAULT 'system' NOT NULL,
	CONSTRAINT "site_content_key_lang_pk" PRIMARY KEY("key","lang")
);
