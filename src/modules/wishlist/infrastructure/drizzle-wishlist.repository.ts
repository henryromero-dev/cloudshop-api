import { Injectable } from '@nestjs/common';
import { and, count, desc, eq } from 'drizzle-orm';
import { Database } from '../../../database/database.service.js';
import { wishlistItems } from '../../../database/schema.js';
import { WishlistRepository } from '../domain/wishlist.js';

@Injectable()
export class DrizzleWishlistRepository extends WishlistRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async listProductIds(userId: string): Promise<string[]> {
    const rows = await this.database.client
      .select({ productId: wishlistItems.productId })
      .from(wishlistItems)
      .where(eq(wishlistItems.userId, userId))
      .orderBy(desc(wishlistItems.createdAt));
    return rows.map((row) => row.productId);
  }

  public async count(userId: string): Promise<number> {
    const [row] = await this.database.client.select({ total: count() }).from(wishlistItems).where(eq(wishlistItems.userId, userId));
    return row.total;
  }

  public async has(userId: string, productId: string): Promise<boolean> {
    const [row] = await this.database.client
      .select({ productId: wishlistItems.productId })
      .from(wishlistItems)
      .where(and(eq(wishlistItems.userId, userId), eq(wishlistItems.productId, productId)))
      .limit(1);
    return row !== undefined;
  }

  public async add(userId: string, productId: string): Promise<void> {
    await this.database.client.insert(wishlistItems).values({ userId, productId }).onConflictDoNothing();
  }

  public async remove(userId: string, productId: string): Promise<void> {
    await this.database.client.delete(wishlistItems).where(and(eq(wishlistItems.userId, userId), eq(wishlistItems.productId, productId)));
  }
}
