import { Injectable } from '@nestjs/common';
import { asc, eq, sql } from 'drizzle-orm';
import { Database } from '../../../database/database.service.js';
import { cartItems } from '../../../database/schema.js';
import { CartItem, CartRepository } from '../domain/cart.js';

@Injectable()
export class DrizzleCartRepository extends CartRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async find(userId: string): Promise<CartItem[]> {
    return this.database.client
      .select({ variantId: cartItems.variantId, quantity: cartItems.quantity })
      .from(cartItems)
      .where(eq(cartItems.userId, userId))
      .orderBy(asc(cartItems.position));
  }

  public async replace(userId: string, items: CartItem[]): Promise<void> {
    await this.database.transaction(async () => {
      const db = this.database.client;
      // One writer per user at a time: two simultaneous saves would otherwise collide on the primary key.
      await db.execute(sql`select id from users where id = ${userId} for update`);
      await db.delete(cartItems).where(eq(cartItems.userId, userId));
      if (items.length) {
        await db.insert(cartItems).values(items.map((item, position) => ({ userId, position, ...item })));
      }
    });
  }
}
