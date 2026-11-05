import { Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, ne } from 'drizzle-orm';
import { Page, PageRequest, offsetOf } from '../../../common/domain/page.js';
import { Database } from '../../../database/database.service.js';
import { categories, productCategories } from '../../../database/schema.js';
import { Category, CategoryInput, CategoryRepository } from '../domain/category.js';

type CategoryRow = typeof categories.$inferSelect;

const alive = isNull(categories.deletedAt);

const toDomain = (row: CategoryRow): Category => ({
  id: row.id,
  name: row.name,
  code: row.code,
  description: row.description,
  image: row.image,
  featured: row.featured,
  meta: {
    title: row.metaTitle,
    keywords: row.metaKeywords,
    description: row.metaDescription,
  },
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  createdBy: row.createdBy,
  updatedBy: row.updatedBy,
});

const toColumns = (input: CategoryInput) => ({
  name: input.name,
  code: input.code,
  description: input.description,
  image: input.image,
  featured: input.featured,
  metaTitle: input.meta.title,
  metaKeywords: input.meta.keywords,
  metaDescription: input.meta.description,
});

@Injectable()
export class DrizzleCategoryRepository extends CategoryRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async list(request: PageRequest): Promise<Page<Category>> {
    const db = this.database.client;
    const rows = await db
      .select()
      .from(categories)
      .where(alive)
      .orderBy(asc(categories.name))
      .limit(request.pageSize)
      .offset(offsetOf(request));
    const [{ total }] = await db.select({ total: count() }).from(categories).where(alive);
    return { items: rows.map(toDomain), total, page: request.page, pageSize: request.pageSize };
  }

  public async listAll(): Promise<Category[]> {
    const rows = await this.database.client.select().from(categories).where(alive).orderBy(asc(categories.name));
    return rows.map(toDomain);
  }

  public async listFeatured(limit: number): Promise<Category[]> {
    const rows = await this.database.client
      .select()
      .from(categories)
      .where(and(alive, eq(categories.featured, true), isNotNull(categories.image), ne(categories.image, '')))
      .orderBy(desc(categories.createdAt))
      .limit(limit);
    return rows.map(toDomain);
  }

  public async findById(id: string): Promise<Category | null> {
    const [row] = await this.database.client
      .select()
      .from(categories)
      .where(and(alive, eq(categories.id, id)))
      .limit(1);
    return row ? toDomain(row) : null;
  }

  public async existingIds(ids: string[]): Promise<string[]> {
    if (!ids.length) {
      return [];
    }
    const rows = await this.database.client
      .select({ id: categories.id })
      .from(categories)
      .where(and(alive, inArray(categories.id, ids)));
    return rows.map((row) => row.id);
  }

  public async create(input: CategoryInput, actor: string): Promise<Category> {
    const [row] = await this.database.client
      .insert(categories)
      .values({ ...toColumns(input), createdBy: actor, updatedBy: actor })
      .returning();
    return toDomain(row);
  }

  public async update(id: string, input: CategoryInput, actor: string): Promise<Category | null> {
    const [row] = await this.database.client
      .update(categories)
      .set({ ...toColumns(input), updatedBy: actor, updatedAt: new Date() })
      .where(and(alive, eq(categories.id, id)))
      .returning();
    return row ? toDomain(row) : null;
  }

  /**
   * Soft delete: the row stays for history, but it disappears everywhere and stops classifying products.
   */
  public async delete(id: string, actor: string): Promise<boolean> {
    return this.database.transaction(async () => {
      const db = this.database.client;
      const rows = await db
        .update(categories)
        .set({ deletedAt: new Date(), updatedBy: actor, updatedAt: new Date() })
        .where(and(alive, eq(categories.id, id)))
        .returning({ id: categories.id });
      if (!rows.length) {
        return false;
      }
      await db.delete(productCategories).where(eq(productCategories.categoryId, id));
      return true;
    });
  }
}
