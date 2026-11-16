import { Injectable } from '@nestjs/common';
import { SQL, and, count, desc, eq, isNotNull, isNull } from 'drizzle-orm';
import { Page, PageRequest, offsetOf } from '../../../common/domain/page.js';
import { Database } from '../../../database/database.service.js';
import { productReviews, products } from '../../../database/schema.js';
import {
  AdminReview,
  AdminReviewFilter,
  NewReview,
  Review,
  ReviewRepository,
  ReviewVisibility,
} from '../domain/review.js';

type Row = typeof productReviews.$inferSelect;

const toDomain = (row: Row): Review => ({
  id: row.id,
  productId: row.productId,
  userId: row.userId,
  orderId: row.orderId,
  variants: row.variants,
  authorName: row.authorName,
  rating: row.rating,
  title: row.title,
  comment: row.comment,
  reply: row.reply,
  repliedAt: row.repliedAt,
  hiddenAt: row.hiddenAt,
  hiddenBy: row.hiddenBy,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

@Injectable()
export class DrizzleReviewRepository extends ReviewRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async findById(id: string): Promise<Review | null> {
    const [row] = await this.database.client.select().from(productReviews).where(eq(productReviews.id, id)).limit(1);
    return row ? toDomain(row) : null;
  }

  public async listByUserAndProduct(userId: string, productId: string): Promise<Review[]> {
    const rows = await this.database.client
      .select()
      .from(productReviews)
      .where(and(eq(productReviews.userId, userId), eq(productReviews.productId, productId)))
      .orderBy(desc(productReviews.createdAt));
    return rows.map(toDomain);
  }

  public async create(review: NewReview, actor: string): Promise<Review> {
    const [row] = await this.database.client
      .insert(productReviews)
      .values({ ...review, createdBy: actor, updatedBy: actor })
      .returning();
    return toDomain(row);
  }

  public async setText(id: string, text: { title: string; comment: string }, actor: string): Promise<Review | null> {
    const [row] = await this.database.client
      .update(productReviews)
      .set({ title: text.title, comment: text.comment, updatedBy: actor, updatedAt: new Date() })
      .where(eq(productReviews.id, id))
      .returning();
    return row ? toDomain(row) : null;
  }

  public async listVisible(productId: string, request: PageRequest, rating?: number): Promise<Page<Review>> {
    const where = and(
      eq(productReviews.productId, productId),
      isNull(productReviews.hiddenAt),
      rating === undefined ? undefined : eq(productReviews.rating, rating),
    );
    const db = this.database.client;
    const rows = await db
      .select()
      .from(productReviews)
      .where(where)
      .orderBy(desc(productReviews.createdAt))
      .limit(request.pageSize)
      .offset(offsetOf(request));
    const [{ total }] = await db.select({ total: count() }).from(productReviews).where(where);
    return { items: rows.map(toDomain), total, page: request.page, pageSize: request.pageSize };
  }

  public async lockProduct(productId: string): Promise<void> {
    await this.database.client.select({ id: products.id }).from(products).where(eq(products.id, productId)).for('update');
  }

  public async productIdsReviewedInOrder(userId: string, orderId: string): Promise<string[]> {
    const rows = await this.database.client
      .select({ productId: productReviews.productId })
      .from(productReviews)
      .where(and(eq(productReviews.userId, userId), eq(productReviews.orderId, orderId)));
    return rows.map((row) => row.productId);
  }

  public async distribution(productId: string): Promise<number[]> {
    const rows = await this.database.client
      .select({ rating: productReviews.rating, votes: count() })
      .from(productReviews)
      .where(and(eq(productReviews.productId, productId), isNull(productReviews.hiddenAt)))
      .groupBy(productReviews.rating);
    const distribution = [0, 0, 0, 0, 0];
    for (const row of rows) {
      distribution[row.rating - 1] = row.votes;
    }
    return distribution;
  }

  public async listAdmin(request: PageRequest, filter: AdminReviewFilter): Promise<Page<AdminReview>> {
    const conditions: SQL[] = [];
    if (filter.visibility === ReviewVisibility.Visible) {
      conditions.push(isNull(productReviews.hiddenAt));
    } else if (filter.visibility === ReviewVisibility.Hidden) {
      conditions.push(isNotNull(productReviews.hiddenAt));
    }
    if (filter.productId) {
      conditions.push(eq(productReviews.productId, filter.productId));
    }
    const where = conditions.length ? and(...conditions) : undefined;
    const db = this.database.client;
    const rows = await db
      .select({ review: productReviews, productName: products.name })
      .from(productReviews)
      .innerJoin(products, and(eq(products.id, productReviews.productId), isNull(products.deletedAt)))
      .where(where)
      .orderBy(desc(productReviews.createdAt))
      .limit(request.pageSize)
      .offset(offsetOf(request));
    const [{ total }] = await db
      .select({ total: count() })
      .from(productReviews)
      .innerJoin(products, and(eq(products.id, productReviews.productId), isNull(products.deletedAt)))
      .where(where);
    return {
      items: rows.map((row) => ({ ...toDomain(row.review), productName: row.productName })),
      total,
      page: request.page,
      pageSize: request.pageSize,
    };
  }

  public async setHidden(id: string, hidden: boolean, actor: string): Promise<Review | null> {
    const now = new Date();
    const [row] = await this.database.client
      .update(productReviews)
      .set({ hiddenAt: hidden ? now : null, hiddenBy: hidden ? actor : null, updatedBy: actor, updatedAt: now })
      .where(eq(productReviews.id, id))
      .returning();
    return row ? toDomain(row) : null;
  }

  public async setReply(id: string, reply: string | null, actor: string): Promise<Review | null> {
    const now = new Date();
    const [row] = await this.database.client
      .update(productReviews)
      .set({ reply, repliedAt: reply ? now : null, updatedBy: actor, updatedAt: now })
      .where(eq(productReviews.id, id))
      .returning();
    return row ? toDomain(row) : null;
  }
}
