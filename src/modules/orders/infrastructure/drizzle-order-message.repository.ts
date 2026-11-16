import { Injectable } from '@nestjs/common';
import { and, count, countDistinct, desc, eq, inArray, isNull, max, ne } from 'drizzle-orm';
import { Page, PageRequest, offsetOf } from '../../../common/domain/page.js';
import { Database } from '../../../database/database.service.js';
import { customers, orderMessages, orders } from '../../../database/schema.js';
import {
  InboxThread,
  MAX_THREAD_MESSAGES,
  MessageSender,
  NewOrderMessage,
  OrderMessage,
  OrderMessageRepository,
  UnreadByOrder,
  UnreadOverview,
} from '../domain/order-message.js';

const toDomain = (row: typeof orderMessages.$inferSelect): OrderMessage => ({
  id: row.id,
  orderId: row.orderId,
  sender: row.sender,
  body: row.body,
  attachmentKey: row.attachmentKey,
  createdAt: row.createdAt,
  readAt: row.readAt,
});

@Injectable()
export class DrizzleOrderMessageRepository extends OrderMessageRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async create(message: NewOrderMessage): Promise<OrderMessage> {
    const [created] = await this.database.client.insert(orderMessages).values(message).returning();
    return toDomain(created);
  }

  public async listByOrder(orderId: string): Promise<OrderMessage[]> {
    const rows = await this.database.client
      .select()
      .from(orderMessages)
      .where(eq(orderMessages.orderId, orderId))
      .orderBy(desc(orderMessages.createdAt))
      .limit(MAX_THREAD_MESSAGES);
    return rows.reverse().map(toDomain);
  }

  public async findById(orderId: string, messageId: string): Promise<OrderMessage | null> {
    const [row] = await this.database.client
      .select()
      .from(orderMessages)
      .where(and(eq(orderMessages.id, messageId), eq(orderMessages.orderId, orderId)))
      .limit(1);
    return row ? toDomain(row) : null;
  }

  public async lastBySender(orderId: string, sender: MessageSender): Promise<OrderMessage | null> {
    const [row] = await this.database.client
      .select()
      .from(orderMessages)
      .where(and(eq(orderMessages.orderId, orderId), eq(orderMessages.sender, sender)))
      .orderBy(desc(orderMessages.createdAt))
      .limit(1);
    return row ? toDomain(row) : null;
  }

  public async markRead(orderId: string, senders: MessageSender[]): Promise<number> {
    const updated = await this.database.client
      .update(orderMessages)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(orderMessages.orderId, orderId),
          inArray(orderMessages.sender, senders),
          isNull(orderMessages.readAt),
        ),
      )
      .returning({ id: orderMessages.id });
    return updated.length;
  }

  public async unreadForUser(userId: string): Promise<UnreadByOrder[]> {
    const rows = await this.database.client
      .select({ orderId: orderMessages.orderId, count: count() })
      .from(orderMessages)
      .innerJoin(orders, eq(orders.id, orderMessages.orderId))
      .where(
        and(
          eq(orders.userId, userId),
          eq(orderMessages.sender, MessageSender.Admin),
          isNull(orderMessages.readAt),
        ),
      )
      .groupBy(orderMessages.orderId);
    return rows;
  }

  public async unreadForOrders(orderIds: string[]): Promise<UnreadByOrder[]> {
    if (!orderIds.length) {
      return [];
    }
    return this.database.client
      .select({ orderId: orderMessages.orderId, count: count() })
      .from(orderMessages)
      .where(
        and(
          inArray(orderMessages.orderId, orderIds),
          eq(orderMessages.sender, MessageSender.Customer),
          isNull(orderMessages.readAt),
        ),
      )
      .groupBy(orderMessages.orderId);
  }

  public async unreadOverview(limit: number): Promise<UnreadOverview> {
    const db = this.database.client;
    const unread = and(eq(orderMessages.sender, MessageSender.Customer), isNull(orderMessages.readAt));
    const [totals] = await db.select({ threads: countDistinct(orderMessages.orderId), messages: count() }).from(orderMessages).where(unread);
    const rows = await db
      .select({ orderId: orderMessages.orderId, unread: count(), lastAt: max(orderMessages.createdAt) })
      .from(orderMessages)
      .where(unread)
      .groupBy(orderMessages.orderId)
      .orderBy(desc(max(orderMessages.createdAt)))
      .limit(limit);
    if (!rows.length) {
      return { threads: [], totalThreads: totals.threads, totalMessages: totals.messages };
    }
    const orderRows = await db
      .select({ id: orders.id, number: orders.number, shipping: orders.shipping, firstName: customers.firstName, lastName: customers.lastName })
      .from(orders)
      .leftJoin(customers, eq(customers.id, orders.customerId))
      .where(inArray(orders.id, rows.map((row) => row.orderId)));
    const orderById = new Map(orderRows.map((row) => [row.id, row]));
    const threads = rows.flatMap((row) => {
      const order = orderById.get(row.orderId);
      if (!order || !row.lastAt) {
        return [];
      }
      const customerName = order.firstName
        ? `${order.firstName} ${order.lastName}`
        : order.shipping
          ? `${order.shipping.firstName} ${order.shipping.lastName}`
          : '';
      return [{ orderId: row.orderId, orderNumber: order.number, customerName, unread: row.unread, lastAt: row.lastAt }];
    });
    return { threads, totalThreads: totals.threads, totalMessages: totals.messages };
  }

  public async unreadThreads(): Promise<number> {
    const [row] = await this.database.client
      .select({ threads: countDistinct(orderMessages.orderId) })
      .from(orderMessages)
      .where(and(eq(orderMessages.sender, MessageSender.Customer), isNull(orderMessages.readAt)));
    return row.threads;
  }

  public async inbox(request: PageRequest): Promise<Page<InboxThread>> {
    const db = this.database.client;
    const written = ne(orderMessages.sender, MessageSender.System);

    const lastActivity = max(orderMessages.createdAt);
    const ids = await db
      .select({ orderId: orderMessages.orderId })
      .from(orderMessages)
      .where(written)
      .groupBy(orderMessages.orderId)
      .orderBy(desc(lastActivity))
      .limit(request.pageSize)
      .offset(offsetOf(request));
    const [{ total }] = await db
      .select({ total: countDistinct(orderMessages.orderId) })
      .from(orderMessages)
      .where(written);

    const orderIds = ids.map((row) => row.orderId);
    if (!orderIds.length) {
      return { items: [], total, page: request.page, pageSize: request.pageSize };
    }

    const orderRows = await db
      .select({
        id: orders.id,
        number: orders.number,
        status: orders.status,
        shipping: orders.shipping,
        firstName: customers.firstName,
        lastName: customers.lastName,
      })
      .from(orders)
      .leftJoin(customers, eq(customers.id, orders.customerId))
      .where(inArray(orders.id, orderIds));
    const lastMessages = await db
      .selectDistinctOn([orderMessages.orderId])
      .from(orderMessages)
      .where(and(written, inArray(orderMessages.orderId, orderIds)))
      .orderBy(orderMessages.orderId, desc(orderMessages.createdAt));
    const unreadRows = await db
      .select({ orderId: orderMessages.orderId, unread: count() })
      .from(orderMessages)
      .where(
        and(
          eq(orderMessages.sender, MessageSender.Customer),
          isNull(orderMessages.readAt),
          inArray(orderMessages.orderId, orderIds),
        ),
      )
      .groupBy(orderMessages.orderId);

    const orderById = new Map(orderRows.map((row) => [row.id, row]));
    const lastByOrder = new Map(lastMessages.map((row) => [row.orderId, row]));
    const unreadByOrder = new Map(unreadRows.map((row) => [row.orderId, row.unread]));

    const items = orderIds.flatMap((orderId): InboxThread[] => {
      const order = orderById.get(orderId);
      const last = lastByOrder.get(orderId);
      if (!order || !last) {
        return [];
      }
      return [
        {
          orderId,
          orderNumber: order.number,
          orderStatus: order.status,
          customerName: order.firstName
            ? `${order.firstName} ${order.lastName}`
            : order.shipping
              ? `${order.shipping.firstName} ${order.shipping.lastName}`
              : '',
          lastMessage: {
            sender: last.sender,
            body: last.body,
            hasAttachment: last.attachmentKey !== null,
            createdAt: last.createdAt,
          },
          unread: unreadByOrder.get(orderId) ?? 0,
        },
      ];
    });
    return { items, total, page: request.page, pageSize: request.pageSize };
  }
}
