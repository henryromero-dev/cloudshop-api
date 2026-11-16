DROP INDEX "product_reviews_product_user_uq";--> statement-breakpoint
ALTER TABLE "product_reviews" ADD COLUMN "order_id" uuid;--> statement-breakpoint
UPDATE "product_reviews" AS r SET "order_id" = (
	SELECT o."id" FROM "orders" o
	JOIN "order_items" i ON i."order_id" = o."id"
	JOIN "variants" v ON v."id" = i."variant_id"
	WHERE o."user_id" = r."user_id" AND o."status" = 'delivered' AND v."product_id" = r."product_id"
	ORDER BY o."created_at" DESC LIMIT 1
);--> statement-breakpoint
DELETE FROM "product_reviews" WHERE "order_id" IS NULL;--> statement-breakpoint
ALTER TABLE "product_reviews" ALTER COLUMN "order_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "product_reviews_order_product_uq" ON "product_reviews" USING btree ("order_id","product_id");--> statement-breakpoint
CREATE INDEX "product_reviews_user_product_idx" ON "product_reviews" USING btree ("user_id","product_id");
