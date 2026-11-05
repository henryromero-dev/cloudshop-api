ALTER TABLE "orders" ADD COLUMN "stock_reserved" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
-- Orders placed through checkout and not cancelled already hold their stock under the previous rules.
UPDATE "orders" SET "stock_reserved" = true WHERE "payment_method" IS NOT NULL AND "status" <> 'cancelled';
