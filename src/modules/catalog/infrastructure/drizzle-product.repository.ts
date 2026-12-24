import { Injectable } from '@nestjs/common';
import {
  SQL,
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  isNull,
  notInArray,
  sql,
} from 'drizzle-orm';
import { Page, PageRequest, offsetOf } from '../../../common/domain/page.js';
import { ConflictError, InsufficientStockError } from '../../../common/errors/domain.errors.js';
import { contains } from '../../../common/infrastructure/sql-helpers.js';
import { Database, Executor } from '../../../database/database.service.js';
import {
  genders,
  productCategories,
  products,
  variants,
} from '../../../database/schema.js';
import {
  Product,
  ProductInput,
  ProductListFilter,
  ProductRepository,
  PurchasableVariant,
  ShopFilter,
  ShopOrderBy,
  StockLine,
  Variant,
  VariantInput,
  VariantOption,
} from '../domain/product.js';

const alive = isNull(products.deletedAt);
const aliveVariant = isNull(variants.deletedAt);

const loadAggregates = (executor: Executor, ids: string[]) =>
  executor.query.products.findMany({
    where: and(alive, inArray(products.id, ids)),
    with: {
      categoryLinks: true,
      variants: {
        where: aliveVariant,
        orderBy: (variant, { asc: ascending }) => [ascending(variant.zIndex)],
        with: { color: true, size: true, gender: true },
      },
    },
  });

type ProductAggregate = Awaited<ReturnType<typeof loadAggregates>>[number];
type VariantAggregate = ProductAggregate['variants'][number];

const variantToDomain = (row: VariantAggregate): Variant => ({
  id: row.id,
  name: row.name,
  sku: row.sku,
  stock: row.stock,
  price: row.price,
  discount: row.discount,
  tax: row.tax,
  image: row.image,
  isMain: row.isMain,
  active: row.active,
  zIndex: row.zIndex,
  color: row.color,
  size: row.size ? { id: row.size.id, name: row.size.name, code: row.size.code } : null,
  gender: row.gender,
});

const productToDomain = (row: ProductAggregate): Product => ({
  id: row.id,
  name: row.name,
  description: row.description,
  brand: row.brand,
  weight: row.weight,
  freeShipping: row.freeShipping,
  keywords: row.keywords,
  published: row.published,
  featured: row.featured,
  isNew: row.isNew,
  mainImage: row.mainImage,
  ratingAverage: row.ratingAverage,
  ratingCount: row.ratingCount,
  categoryIds: row.categoryLinks.map((link) => link.categoryId),
  variants: row.variants.map(variantToDomain),
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  createdBy: row.createdBy,
  updatedBy: row.updatedBy,
});

const productColumns = (input: ProductInput) => ({
  name: input.name,
  description: input.description,
  brand: input.brand,
  weight: input.weight,
  freeShipping: input.freeShipping,
  keywords: input.keywords,
  published: input.published,
  featured: input.featured,
  isNew: input.isNew,
  mainImage: input.mainImage,
});

const variantColumns = (input: VariantInput, index: number) => ({
  name: input.name,
  sku: input.sku,
  stock: input.stock,
  price: input.price,
  discount: input.discount,
  tax: input.tax,
  image: input.image,
  active: input.active,
  colorId: input.colorId,
  sizeId: input.sizeId,
  genderId: input.genderId,
  isMain: index === 0,
  zIndex: index,
});

@Injectable()
export class DrizzleProductRepository extends ProductRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async list(request: PageRequest, filter: ProductListFilter): Promise<Page<Product>> {
    const conditions: SQL[] = [alive];
    if (filter.name) conditions.push(ilike(products.name, contains(filter.name)));
    if (filter.brand) conditions.push(ilike(products.brand, contains(filter.brand)));
    if (filter.published !== undefined) conditions.push(eq(products.published, filter.published));

    return this.page(and(...conditions), [desc(products.createdAt), asc(products.id)], request);
  }

  public async search(filter: ShopFilter): Promise<Page<Product>> {
    const db = this.database.client;
    const conditions: SQL[] = [alive, eq(products.published, true)];

    if (filter.productName) conditions.push(ilike(products.name, contains(filter.productName)));
    if (filter.categoryId) {
      conditions.push(
        exists(
          db
            .select({ one: sql`1` })
            .from(productCategories)
            .where(
              and(
                eq(productCategories.productId, products.id),
                eq(productCategories.categoryId, filter.categoryId),
              ),
            ),
        ),
      );
    }

    const variantConditions: SQL[] = [
      eq(variants.productId, products.id),
      eq(variants.active, true),
      aliveVariant,
    ];
    if (filter.colorId) variantConditions.push(eq(variants.colorId, filter.colorId));
    if (filter.sizeId) variantConditions.push(eq(variants.sizeId, filter.sizeId));
    if (filter.genderCode) {
      variantConditions.push(
        inArray(
          variants.genderId,
          db.select({ id: genders.id }).from(genders).where(eq(genders.code, filter.genderCode)),
        ),
      );
    }
    conditions.push(exists(db.select({ one: sql`1` }).from(variants).where(and(...variantConditions))));

    return this.page(and(...conditions), this.shopOrder(filter.orderBy), filter);
  }

  public async listFeatured(limit: number): Promise<Product[]> {
    return this.listFlagged(eq(products.featured, true), limit);
  }

  public async listNew(limit: number): Promise<Product[]> {
    return this.listFlagged(eq(products.isNew, true), limit);
  }

  public async findById(id: string): Promise<Product | null> {
    const [product] = await this.load([id]);
    return product ?? null;
  }

  public async findByIds(ids: string[]): Promise<Product[]> {
    return this.load(ids);
  }

  public async findVariantOptions(query: string, limit: number): Promise<VariantOption[]> {
    const conditions: SQL[] = [aliveVariant, alive, eq(variants.active, true)];
    if (query.trim()) conditions.push(ilike(variants.name, contains(query)));

    return this.database.client
      .select({
        productId: variants.productId,
        variantId: variants.id,
        name: variants.name,
        sku: variants.sku,
        image: variants.image,
        price: variants.price,
        discount: variants.discount,
        tax: variants.tax,
      })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(and(...conditions))
      .orderBy(asc(variants.name))
      .limit(limit);
  }

  public async findPurchasableVariants(ids: string[]): Promise<PurchasableVariant[]> {
    if (!ids.length) {
      return [];
    }
    return this.database.client
      .select({
        productId: variants.productId,
        variantId: variants.id,
        productName: products.name,
        weight: products.weight,
        freeShipping: products.freeShipping,
        name: variants.name,
        sku: variants.sku,
        image: variants.image,
        price: variants.price,
        discount: variants.discount,
        tax: variants.tax,
        stock: variants.stock,
        active: variants.active,
        published: products.published,
      })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(and(aliveVariant, alive, inArray(variants.id, ids)));
  }

  public async create(input: ProductInput, actor: string): Promise<Product> {
    const id = await this.database.transaction(async () => {
      const db = this.database.client;
      const [created] = await db
        .insert(products)
        .values({ ...productColumns(input), createdBy: actor, updatedBy: actor })
        .returning({ id: products.id });

      await this.replaceCategories(created.id, input.categoryIds);
      if (input.variants.length) {
        await db
          .insert(variants)
          .values(input.variants.map((variant, index) => ({ productId: created.id, ...variantColumns(variant, index) })));
      }
      return created.id;
    });
    return (await this.findById(id)) as Product;
  }

  public async update(id: string, input: ProductInput, actor: string): Promise<Product | null> {
    const updated = await this.database.transaction(async () => {
      const db = this.database.client;
      const rows = await db
        .update(products)
        .set({ ...productColumns(input), updatedBy: actor, updatedAt: new Date() })
        .where(and(alive, eq(products.id, id)))
        .returning({ id: products.id });
      if (!rows.length) {
        return false;
      }
      await this.replaceCategories(id, input.categoryIds);
      await this.syncVariants(id, input.variants);
      return true;
    });
    return updated ? this.findById(id) : null;
  }

  public async updateRating(id: string, average: number, count: number): Promise<void> {
    await this.database.client
      .update(products)
      .set({ ratingAverage: average, ratingCount: count })
      .where(eq(products.id, id));
  }

  /**
   * Soft delete: the product and its variants stay in the table because orders refer to them,
   * but they leave the shop, the back office and the stock counts.
   */
  public async delete(id: string, actor: string): Promise<boolean> {
    return this.database.transaction(async () => {
      const db = this.database.client;
      const now = new Date();
      const rows = await db
        .update(products)
        .set({ deletedAt: now, published: false, updatedBy: actor, updatedAt: now })
        .where(and(alive, eq(products.id, id)))
        .returning({ id: products.id });
      if (!rows.length) {
        return false;
      }
      await db
        .update(variants)
        .set({ deletedAt: now, active: false })
        .where(and(aliveVariant, eq(variants.productId, id)));
      return true;
    });
  }

  public async decrementStock(lines: StockLine[], options: { sellableOnly?: boolean } = {}): Promise<void> {
    const sellableOnly = options.sellableOnly ?? true;
    const db = this.database.client;
    const ordered = [...lines].sort((a, b) => a.variantId.localeCompare(b.variantId));
    for (const line of ordered) {
      // Only what can still be sold: a variant retired, deactivated or unpublished meanwhile counts as out of stock.
      const updated = await db
        .update(variants)
        .set({ stock: sql`${variants.stock} - ${line.quantity}` })
        .where(
          and(
            eq(variants.id, line.variantId),
            sql`${variants.stock} >= ${line.quantity}`,
            ...(sellableOnly
              ? [
                  aliveVariant,
                  eq(variants.active, true),
                  exists(
                    db
                      .select({ one: sql`1` })
                      .from(products)
                      .where(and(eq(products.id, variants.productId), alive, eq(products.published, true))),
                  ),
                ]
              : []),
          ),
        )
        .returning({ id: variants.id });
      if (!updated.length) {
        throw new InsufficientStockError(line.variantId);
      }
    }
  }

  public async incrementStock(lines: StockLine[]): Promise<void> {
    const db = this.database.client;
    const ordered = [...lines].sort((a, b) => a.variantId.localeCompare(b.variantId));
    for (const line of ordered) {
      await db
        .update(variants)
        .set({ stock: sql`${variants.stock} + ${line.quantity}` })
        .where(eq(variants.id, line.variantId));
    }
  }

  private shopOrder(orderBy?: ShopOrderBy): SQL[] {
    const cheapest = sql`(select min(${variants.price} * (1 + ${variants.tax} / 100.0) * (1 - ${variants.discount} / 100.0)) from ${variants} where ${variants.productId} = ${products.id} and ${variants.active} and ${variants.deletedAt} is null)`;
    switch (orderBy) {
      case ShopOrderBy.PriceAsc:
        return [sql`${cheapest} asc`, asc(products.name), asc(products.id)];
      case ShopOrderBy.PriceDesc:
        return [sql`${cheapest} desc`, asc(products.name), asc(products.id)];
      case ShopOrderBy.NameAsc:
        return [asc(products.name), asc(products.id)];
      case ShopOrderBy.NameDesc:
        return [desc(products.name), asc(products.id)];
      default:
        return [desc(products.createdAt), asc(products.name), asc(products.id)];
    }
  }

  private async listFlagged(flag: SQL, limit: number): Promise<Product[]> {
    const hasActiveVariant = exists(
      this.database.client
        .select({ one: sql`1` })
        .from(variants)
        .where(and(eq(variants.productId, products.id), eq(variants.active, true), aliveVariant)),
    );
    const ids = await this.database.client
      .select({ id: products.id })
      .from(products)
      .where(and(alive, eq(products.published, true), flag, hasActiveVariant))
      .orderBy(desc(products.createdAt))
      .limit(limit);
    return this.load(ids.map((row) => row.id));
  }

  /**
   * Two-step pagination: ids first (cheap, ordered, filtered), then one hydration query for the aggregates.
   */
  private async page(where: SQL | undefined, order: SQL[], request: PageRequest): Promise<Page<Product>> {
    const db = this.database.client;
    const idRows = await db
      .select({ id: products.id })
      .from(products)
      .where(where)
      .orderBy(...order)
      .limit(request.pageSize)
      .offset(offsetOf(request));
    const [{ total }] = await db.select({ total: count() }).from(products).where(where);
    const items = await this.load(idRows.map((row) => row.id));
    return { items, total, page: request.page, pageSize: request.pageSize };
  }

  private async load(ids: string[]): Promise<Product[]> {
    if (!ids.length) {
      return [];
    }
    const rows = await loadAggregates(this.database.client, ids);
    const byId = new Map(rows.map((row) => [row.id, productToDomain(row)]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }

  private async replaceCategories(productId: string, categoryIds: string[]): Promise<void> {
    const db = this.database.client;
    await db.delete(productCategories).where(eq(productCategories.productId, productId));
    if (categoryIds.length) {
      await db
        .insert(productCategories)
        .values([...new Set(categoryIds)].map((categoryId) => ({ productId, categoryId })));
    }
  }

  private async syncVariants(productId: string, incoming: VariantInput[]): Promise<void> {
    const db = this.database.client;
    // Locked, so a checkout cannot change the stock between the comparison below and the update.
    const existing = await db
      .select({ id: variants.id, stock: variants.stock })
      .from(variants)
      .where(and(aliveVariant, eq(variants.productId, productId)))
      .orderBy(asc(variants.id))
      .for('update');
    const existingIds = new Set(existing.map((row) => row.id));
    const stockOf = new Map(existing.map((row) => [row.id, row.stock]));
    const keptIds = incoming.flatMap((variant) => (variant.id && existingIds.has(variant.id) ? [variant.id] : []));

    // Removed variants are retired, never deleted: past orders still reference them.
    const retire = { deletedAt: new Date(), active: false };
    if (keptIds.length) {
      await db
        .update(variants)
        .set(retire)
        .where(and(aliveVariant, eq(variants.productId, productId), notInArray(variants.id, keptIds)));
    } else {
      await db.update(variants).set(retire).where(and(aliveVariant, eq(variants.productId, productId)));
    }

    for (const [index, variant] of incoming.entries()) {
      if (variant.id && existingIds.has(variant.id)) {
        const { stock, ...withoutStock } = variantColumns(variant, index);
        let columns: typeof withoutStock & { stock?: number } = { ...withoutStock, stock };
        if (variant.expectedStock !== undefined) {
          if (stock === variant.expectedStock) {
            columns = withoutStock;
          } else if (stockOf.get(variant.id) !== variant.expectedStock) {
            throw new ConflictError(
              'The stock changed while you were editing. Reload the product and try again.',
              'stale_stock',
            );
          }
        }
        await db.update(variants).set(columns).where(eq(variants.id, variant.id));
      } else {
        await db.insert(variants).values({ productId, ...variantColumns(variant, index) });
      }
    }
  }
}
