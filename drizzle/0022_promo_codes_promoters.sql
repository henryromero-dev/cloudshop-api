CREATE TYPE "public"."payout_method" AS ENUM('pago_movil', 'binance', 'paypal', 'other');--> statement-breakpoint
CREATE TYPE "public"."promo_discount_type" AS ENUM('percentage', 'fixed');--> statement-breakpoint
CREATE TYPE "public"."redemption_status" AS ENUM('none', 'pending', 'approved', 'paid', 'cancelled');--> statement-breakpoint
CREATE TABLE "promo_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(32) NOT NULL,
	"description" varchar(200) DEFAULT '' NOT NULL,
	"promoter_id" uuid,
	"discount_type" "promo_discount_type" NOT NULL,
	"discount_value" numeric(12, 2) NOT NULL,
	"max_discount" numeric(12, 2),
	"min_order_amount" numeric(12, 2),
	"commission_rate" numeric(5, 2),
	"max_uses" integer,
	"max_uses_per_customer" integer,
	"uses_count" integer DEFAULT 0 NOT NULL,
	"starts_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(64) DEFAULT 'system' NOT NULL,
	"updated_by" varchar(64) DEFAULT 'system' NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "promo_codes_discount_value_positive" CHECK ("promo_codes"."discount_value" > 0),
	CONSTRAINT "promo_codes_percentage_cap" CHECK ("promo_codes"."discount_type" <> 'percentage' or "promo_codes"."discount_value" <= 100),
	CONSTRAINT "promo_codes_max_discount_positive" CHECK ("promo_codes"."max_discount" is null or "promo_codes"."max_discount" > 0),
	CONSTRAINT "promo_codes_min_order_non_negative" CHECK ("promo_codes"."min_order_amount" is null or "promo_codes"."min_order_amount" >= 0),
	CONSTRAINT "promo_codes_commission_range" CHECK ("promo_codes"."commission_rate" is null or "promo_codes"."commission_rate" between 0 and 100),
	CONSTRAINT "promo_codes_max_uses_positive" CHECK ("promo_codes"."max_uses" is null or "promo_codes"."max_uses" > 0),
	CONSTRAINT "promo_codes_max_uses_per_customer_positive" CHECK ("promo_codes"."max_uses_per_customer" is null or "promo_codes"."max_uses_per_customer" > 0),
	CONSTRAINT "promo_codes_uses_count_non_negative" CHECK ("promo_codes"."uses_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "promo_redemptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"promo_code_id" uuid NOT NULL,
	"promoter_id" uuid,
	"order_id" uuid NOT NULL,
	"user_id" uuid,
	"customer_email" varchar(254) NOT NULL,
	"code_snapshot" varchar(32) NOT NULL,
	"discount_type" "promo_discount_type" NOT NULL,
	"discount_value" numeric(12, 2) NOT NULL,
	"max_discount" numeric(12, 2),
	"discount_amount" numeric(12, 2) NOT NULL,
	"commissionable_amount" numeric(12, 2) NOT NULL,
	"commission_rate" numeric(5, 2) DEFAULT 0 NOT NULL,
	"commission_amount" numeric(12, 2) DEFAULT 0 NOT NULL,
	"status" "redemption_status" DEFAULT 'pending' NOT NULL,
	"status_reason" varchar(240) DEFAULT '' NOT NULL,
	"approved_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"payout_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(64) DEFAULT 'system' NOT NULL,
	"updated_by" varchar(64) DEFAULT 'system' NOT NULL,
	CONSTRAINT "promo_redemptions_amounts_non_negative" CHECK ("promo_redemptions"."discount_amount" >= 0 and "promo_redemptions"."commissionable_amount" >= 0 and "promo_redemptions"."commission_amount" >= 0),
	CONSTRAINT "promo_redemptions_commission_range" CHECK ("promo_redemptions"."commission_rate" between 0 and 100),
	CONSTRAINT "promo_redemptions_paid_requires_payout" CHECK ("promo_redemptions"."status" <> 'paid' or "promo_redemptions"."payout_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "promoter_payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"promoter_id" uuid NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"method" "payout_method" NOT NULL,
	"reference" varchar(120) DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"paid_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(64) DEFAULT 'system' NOT NULL,
	"updated_by" varchar(64) DEFAULT 'system' NOT NULL,
	CONSTRAINT "promoter_payouts_amount_positive" CHECK ("promoter_payouts"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "promoters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"email" varchar(254) NOT NULL,
	"user_id" uuid,
	"default_commission_rate" numeric(5, 2) DEFAULT 10 NOT NULL,
	"payout_method" "payout_method",
	"payout_details" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(64) DEFAULT 'system' NOT NULL,
	"updated_by" varchar(64) DEFAULT 'system' NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "promoters_commission_range" CHECK ("promoters"."default_commission_rate" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "checkout_intents" ADD COLUMN "promo" jsonb;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "promo_code_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "promo_code" varchar(32);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "promo_discount" numeric(12, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_promoter_id_promoters_id_fk" FOREIGN KEY ("promoter_id") REFERENCES "public"."promoters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_redemptions" ADD CONSTRAINT "promo_redemptions_promo_code_id_promo_codes_id_fk" FOREIGN KEY ("promo_code_id") REFERENCES "public"."promo_codes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_redemptions" ADD CONSTRAINT "promo_redemptions_promoter_id_promoters_id_fk" FOREIGN KEY ("promoter_id") REFERENCES "public"."promoters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_redemptions" ADD CONSTRAINT "promo_redemptions_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_redemptions" ADD CONSTRAINT "promo_redemptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_redemptions" ADD CONSTRAINT "promo_redemptions_payout_id_promoter_payouts_id_fk" FOREIGN KEY ("payout_id") REFERENCES "public"."promoter_payouts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promoter_payouts" ADD CONSTRAINT "promoter_payouts_promoter_id_promoters_id_fk" FOREIGN KEY ("promoter_id") REFERENCES "public"."promoters"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promoters" ADD CONSTRAINT "promoters_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "promo_codes_code_upper_uq" ON "promo_codes" USING btree (upper("code")) WHERE "promo_codes"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "promo_codes_promoter_idx" ON "promo_codes" USING btree ("promoter_id");--> statement-breakpoint
CREATE UNIQUE INDEX "promo_redemptions_order_uq" ON "promo_redemptions" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "promo_redemptions_code_idx" ON "promo_redemptions" USING btree ("promo_code_id","created_at");--> statement-breakpoint
CREATE INDEX "promo_redemptions_promoter_idx" ON "promo_redemptions" USING btree ("promoter_id","status","created_at");--> statement-breakpoint
CREATE INDEX "promo_redemptions_customer_email_idx" ON "promo_redemptions" USING btree ("promo_code_id",lower("customer_email"));--> statement-breakpoint
CREATE INDEX "promo_redemptions_user_idx" ON "promo_redemptions" USING btree ("promo_code_id","user_id");--> statement-breakpoint
CREATE INDEX "promo_redemptions_payout_idx" ON "promo_redemptions" USING btree ("payout_id");--> statement-breakpoint
CREATE INDEX "promoter_payouts_promoter_idx" ON "promoter_payouts" USING btree ("promoter_id","paid_at");--> statement-breakpoint
CREATE UNIQUE INDEX "promoters_email_lower_uq" ON "promoters" USING btree (lower("email")) WHERE "promoters"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "promoters_user_uq" ON "promoters" USING btree ("user_id") WHERE "promoters"."deleted_at" is null and "promoters"."user_id" is not null;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_promo_code_id_promo_codes_id_fk" FOREIGN KEY ("promo_code_id") REFERENCES "public"."promo_codes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_promo_discount_non_negative" CHECK ("orders"."promo_discount" >= 0);