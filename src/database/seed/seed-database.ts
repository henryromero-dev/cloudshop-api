import { resolve } from 'node:path';
import bcrypt from 'bcryptjs';
import { sql } from 'drizzle-orm';
import { NodePgDatabase, drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import sharp from 'sharp';
import { calculateItemTotal, calculateOrderTotals } from '../../modules/orders/domain/order-pricing.js';
import * as schema from '../schema.js';
import { imageUrlFor, newImageKey } from '../../common/domain/media.js';
import { FileStorage } from '../../modules/media/domain/file-storage.js';
import { LocalDiskFileStorage } from '../../modules/media/infrastructure/local-disk-file-storage.js';
import { buildGarmentSvg } from './garment-image.js';
import {
  CATEGORIES,
  COLORS,
  CUSTOMERS,
  GENDERS,
  ORDERS,
  PRODUCTS,
  SIZES,
} from './seed-data.js';

type Db = NodePgDatabase<typeof schema>;

export interface SeedOptions {
  adminUsername: string;
  adminPassword: string;
  adminEmail: string;
  storageDir: string;
  demoData?: boolean;
}

const SEEDER = 'seed';
const VARIANT_SIZES = ['S', 'M', 'L'];
const SEED_TAX = 10;

/**
 * Idempotent: reference data and the admin account are upserted every run, while the demo catalog, customers and
 * orders are only inserted when the tables are empty and `demoData` is not turned off (so re-running never duplicates or overwrites real data).
 */
export async function seedDatabase(connectionString: string, options: SeedOptions): Promise<void> {
  const pool = new pg.Pool({ connectionString, max: 1 });
  try {
    const db = drizzle(pool, { schema });
    await db.transaction(async (tx) => {
      const reference = await seedReferenceData(tx as unknown as Db);
      await seedAdmin(tx as unknown as Db, options);
      const [{ total }] = await tx.select({ total: sql<number>`count(*)::int` }).from(schema.products);
      if (total === 0 && (options.demoData ?? true)) {
        const categoryIds = await seedCategories(tx as unknown as Db);
        const storage = new LocalDiskFileStorage(resolve(process.cwd(), options.storageDir));
        const variantsByProduct = await seedProducts(tx as unknown as Db, reference, categoryIds, storage);
        const customerIds = await seedCustomers(tx as unknown as Db);
        await seedOrders(tx as unknown as Db, customerIds, variantsByProduct);
      }
    });
  } finally {
    await pool.end();
  }
}

interface ReferenceIds {
  colors: Map<string, { id: string; hex: string; name: string }>;
  sizes: Map<string, string>;
  genders: Map<string, string>;
}

async function seedReferenceData(db: Db): Promise<ReferenceIds> {
  await db.insert(schema.colors).values(COLORS).onConflictDoNothing();
  await db.insert(schema.sizes).values(SIZES).onConflictDoNothing();
  await db.insert(schema.genders).values(GENDERS).onConflictDoNothing();

  const colorRows = await db.select().from(schema.colors);
  const sizeRows = await db.select().from(schema.sizes);
  const genderRows = await db.select().from(schema.genders);
  return {
    colors: new Map(colorRows.map((row) => [row.code, { id: row.id, hex: row.hex, name: row.name }])),
    sizes: new Map(sizeRows.map((row) => [row.code, row.id])),
    genders: new Map(genderRows.map((row) => [row.code, row.id])),
  };
}

async function seedAdmin(db: Db, options: SeedOptions): Promise<void> {
  const existing = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(sql`lower(${schema.users.username}) = lower(${options.adminUsername})`)
    .limit(1);
  if (existing.length) {
    return;
  }
  await db.insert(schema.users).values({
    username: options.adminUsername,
    email: options.adminEmail,
    displayName: 'Store Admin',
    passwordHash: await bcrypt.hash(options.adminPassword, 12),
    role: 'admin',
  });
}

async function seedCategories(db: Db): Promise<Map<string, string>> {
  const rows = await db
    .insert(schema.categories)
    .values(
      CATEGORIES.map((category) => ({
        ...category,
        metaTitle: category.name,
        metaKeywords: `${category.name.toLowerCase()}, clothing`,
        metaDescription: category.description,
        createdBy: SEEDER,
        updatedBy: SEEDER,
      })),
    )
    .returning({ id: schema.categories.id, code: schema.categories.code });
  return new Map(rows.map((row) => [row.code, row.id]));
}

/**
 * Rasterizes the demo t-shirt and writes it to the server's disk exactly like an upload would; returns its url.
 */
async function storeGarmentImage(storage: FileStorage, hex: string, label: string): Promise<string> {
  const webp = await sharp(Buffer.from(buildGarmentSvg(hex, label)))
    .resize({ width: 800 })
    .webp({ quality: 82 })
    .toBuffer();
  const key = newImageKey();
  await storage.write(key, webp);
  return imageUrlFor(key);
}

async function seedProducts(
  db: Db,
  reference: ReferenceIds,
  categoryIds: Map<string, string>,
  storage: FileStorage,
) {
  const variantsByProduct = new Map<string, (typeof schema.variants.$inferSelect)[]>();

  for (const template of PRODUCTS) {
    const [product] = await db
      .insert(schema.products)
      .values({
        name: template.name,
        description: `${template.name} by ${template.brand}. Comfortable, durable and designed for everyday wear.`,
        brand: template.brand,
        weight: 0.4,
        keywords: `${template.name.toLowerCase()}, ${template.brand.toLowerCase()}`,
        published: template.published,
        featured: template.featured,
        isNew: template.isNew,
        createdBy: SEEDER,
        updatedBy: SEEDER,
      })
      .returning({ id: schema.products.id });

    await db
      .insert(schema.productCategories)
      .values({ productId: product.id, categoryId: categoryIds.get(template.category)! });

    const rows: (typeof schema.variants.$inferInsert)[] = [];
    let zIndex = 0;
    for (const colorCode of template.colors) {
      const color = reference.colors.get(colorCode)!;
      const image = await storeGarmentImage(storage, color.hex, template.name);
      for (const sizeCode of VARIANT_SIZES) {
        rows.push({
          productId: product.id,
          name: `${template.name} ${color.name} ${sizeCode}`,
          sku: `${template.code}-${colorCode}-${sizeCode}`,
          stock: 5 + ((zIndex * 7) % 30),
          price: template.basePrice,
          discount: template.discount,
          tax: SEED_TAX,
          image,
          isMain: zIndex === 0,
          active: true,
          zIndex,
          colorId: color.id,
          sizeId: reference.sizes.get(sizeCode)!,
          genderId: reference.genders.get(template.gender)!,
        });
        zIndex += 1;
      }
    }
    variantsByProduct.set(template.code, await db.insert(schema.variants).values(rows).returning());
  }
  return variantsByProduct;
}

async function seedCustomers(db: Db): Promise<Map<string, { id: string; firstName: string; lastName: string }>> {
  const rows = await db
    .insert(schema.customers)
    .values(CUSTOMERS.map((customer) => ({ ...customer, createdBy: SEEDER, updatedBy: SEEDER })))
    .returning();
  return new Map(rows.map((row) => [row.email, row]));
}

async function seedOrders(
  db: Db,
  customers: Map<string, { id: string; firstName: string; lastName: string }>,
  variantsByProduct: Map<string, (typeof schema.variants.$inferSelect)[]>,
): Promise<void> {
  for (const template of ORDERS) {
    const customer = customers.get(template.customerEmail)!;
    const items = template.items.map((item) => {
      const variant = variantsByProduct.get(item.product)![item.variantIndex];
      const base = {
        variantId: variant.id,
        name: variant.name,
        sku: variant.sku,
        image: variant.image,
        quantity: item.quantity,
        price: variant.price,
        discount: variant.discount,
        tax: variant.tax,
      };
      return { ...base, total: calculateItemTotal(base) };
    });
    const totals = calculateOrderTotals(items);

    const [{ next }] = (await db.execute(sql`select nextval('order_number_seq') as next`)).rows as {
      next: string;
    }[];
    const [order] = await db
      .insert(schema.orders)
      .values({
        number: `BD-${next}`,
        customerId: customer.id,
        status: template.status,
        ...totals,
        createdBy: SEEDER,
        updatedBy: SEEDER,
      })
      .returning({ id: schema.orders.id });
    await db.insert(schema.orderItems).values(items.map((item) => ({ orderId: order.id, ...item })));
  }
}
