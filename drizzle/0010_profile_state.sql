ALTER TABLE "profiles" ALTER COLUMN "country" SET DEFAULT 'VE';--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "state" varchar(80) DEFAULT '' NOT NULL;