ALTER TABLE "customers" ADD COLUMN "document_id" varchar(20) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "document_id" varchar(20) DEFAULT '' NOT NULL;