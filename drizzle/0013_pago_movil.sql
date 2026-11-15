ALTER TYPE "public"."payment_method" ADD VALUE 'pago_movil' BEFORE 'contact';--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_pago_movil" jsonb;