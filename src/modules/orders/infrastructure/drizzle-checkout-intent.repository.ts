import { Injectable } from '@nestjs/common';
import { and, eq, lt, or } from 'drizzle-orm';
import { Database } from '../../../database/database.service.js';
import { checkoutIntents } from '../../../database/schema.js';
import { CheckoutIntent, NewCheckoutIntent } from '../domain/checkout.js';
import { CheckoutIntentRepository } from '../domain/checkout-intent.repository.js';

type IntentRow = typeof checkoutIntents.$inferSelect;

/** A capture that has been "in progress" this long is assumed dead (crash, deploy) and may be retried. */
const STALE_CAPTURE_MS = 10 * 60 * 1000;

const toDomain = (row: IntentRow): CheckoutIntent => ({
  id: row.id,
  provider: row.provider,
  providerOrderId: row.providerOrderId,
  status: row.status,
  items: row.items,
  promo: row.promo ?? null,
  shipping: {
    ...row.shipping,
    state: row.shipping.state ?? '',
    documentId: row.shipping.documentId ?? '',
  },
  shippingCost: row.shippingCost,
  amount: row.amount,
  currency: row.currency,
  userId: row.userId,
  orderId: row.orderId,
});

@Injectable()
export class DrizzleCheckoutIntentRepository extends CheckoutIntentRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async create(intent: NewCheckoutIntent): Promise<CheckoutIntent> {
    const [row] = await this.database.client
      .insert(checkoutIntents)
      .values(intent)
      .returning();
    return toDomain(row);
  }

  public async findByProviderOrderId(
    providerOrderId: string,
  ): Promise<CheckoutIntent | null> {
    const [row] = await this.database.client
      .select()
      .from(checkoutIntents)
      .where(eq(checkoutIntents.providerOrderId, providerOrderId))
      .limit(1);
    return row ? toDomain(row) : null;
  }

  public async claim(id: string): Promise<boolean> {
    const staleBefore = new Date(Date.now() - STALE_CAPTURE_MS);
    const rows = await this.database.client
      .update(checkoutIntents)
      .set({ status: 'capturing', claimedAt: new Date() })
      .where(
        and(
          eq(checkoutIntents.id, id),
          or(
            eq(checkoutIntents.status, 'created'),
            and(
              eq(checkoutIntents.status, 'capturing'),
              lt(checkoutIntents.claimedAt, staleBefore),
            ),
          ),
        ),
      )
      .returning({ id: checkoutIntents.id });
    return rows.length > 0;
  }

  public async release(id: string): Promise<void> {
    await this.database.client
      .update(checkoutIntents)
      .set({ status: 'created' })
      .where(
        and(
          eq(checkoutIntents.id, id),
          eq(checkoutIntents.status, 'capturing'),
        ),
      );
  }

  public async fail(id: string): Promise<void> {
    await this.database.client
      .update(checkoutIntents)
      .set({ status: 'failed' })
      .where(eq(checkoutIntents.id, id));
  }

  public async complete(id: string, orderId: string): Promise<void> {
    await this.database.client
      .update(checkoutIntents)
      .set({ status: 'completed', orderId, completedAt: new Date() })
      .where(eq(checkoutIntents.id, id));
  }
}
