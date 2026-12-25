import { Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, sql } from 'drizzle-orm';
import { Page, PageRequest, offsetOf } from '../../../common/domain/page.js';
import { Database, Executor } from '../../../database/database.service.js';
import { customers, orderItems, orders, variants } from '../../../database/schema.js';
import {
  NewOrder,
  NewOrderItem,
  Order,
  OrderRepository,
  OrderSummary,
  OrderUpdate,
} from '../domain/order.js';

const ORDER_NUMBER_PREFIX = 'BD-';

const loadWithItems = (executor: Executor) => ({
  one: (id: string) =>
    executor.query.orders.findFirst({
      where: eq(orders.id, id),
      with: { items: { with: { variant: { columns: { productId: true } } } } },
    }),
  byUser: (userId: string) =>
    executor.query.orders.findMany({
      where: eq(orders.userId, userId),
      with: { items: { with: { variant: { columns: { productId: true } } } } },
      orderBy: desc(orders.createdAt),
    }),
});

type OrderAggregate = NonNullable<
  Awaited<ReturnType<ReturnType<typeof loadWithItems>['one']>>
>;

const toDomain = (row: OrderAggregate): Order => ({
  id: row.id,
  number: row.number,
  customerId: row.customerId,
  userId: row.userId,
  status: row.status,
  items: row.items.map((item) => ({
    id: item.id,
    variantId: item.variantId,
    productId: item.variant?.productId ?? null,
    name: item.name,
    sku: item.sku,
    image: item.image,
    quantity: item.quantity,
    price: item.price,
    discount: item.discount,
    tax: item.tax,
    total: item.total,
  })),
  subtotal: row.subtotal,
  discount: row.discount,
  promo: row.promoCode
    ? {
        codeId: row.promoCodeId,
        code: row.promoCode,
        discount: row.promoDiscount,
      }
    : null,
  tax: row.tax,
  total: row.total,
  shipping: row.shipping
    ? {
        cost: row.shippingCost,
        details: {
          ...row.shipping,
          state: row.shipping.state ?? '',
          documentId: row.shipping.documentId ?? '',
        },
      }
    : null,
  payment: row.paymentMethod
    ? {
        method: row.paymentMethod,
        transactionId: row.paymentTransactionId,
        payerEmail: row.payerEmail,
        contactChannel: row.contactChannel,
        ...(row.paymentPagoMovil ? { pagoMovil: row.paymentPagoMovil } : {}),
      }
    : null,
  stockReserved: row.stockReserved,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  createdBy: row.createdBy,
  updatedBy: row.updatedBy,
});

const itemRows = (orderId: string, items: NewOrderItem[]) =>
  items.map((item) => ({
    orderId,
    variantId: item.variantId,
    name: item.name,
    sku: item.sku,
    image: item.image,
    quantity: item.quantity,
    price: item.price,
    discount: item.discount,
    tax: item.tax,
    total: item.total,
  }));

@Injectable()
export class DrizzleOrderRepository extends OrderRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async list(request: PageRequest): Promise<Page<OrderSummary>> {
    const db = this.database.client;
    const rows = await db
      .select({
        id: orders.id,
        number: orders.number,
        status: orders.status,
        total: orders.total,
        createdAt: orders.createdAt,
        userId: orders.userId,
        shipping: orders.shipping,
        firstName: customers.firstName,
        lastName: customers.lastName,
      })
      .from(orders)
      .leftJoin(customers, eq(customers.id, orders.customerId))
      .orderBy(desc(orders.createdAt))
      .limit(request.pageSize)
      .offset(offsetOf(request));
    const [{ total }] = await db.select({ total: count() }).from(orders);

    const items = rows.map((row) => ({
      id: row.id,
      number: row.number,
      customerName: row.firstName
        ? `${row.firstName} ${row.lastName}`
        : row.shipping
          ? `${row.shipping.firstName} ${row.shipping.lastName}`
          : '',
      status: row.status,
      total: row.total,
      createdAt: row.createdAt,
      hasAccount: row.userId !== null,
    }));
    return { items, total, page: request.page, pageSize: request.pageSize };
  }

  public async listByUser(userId: string): Promise<Order[]> {
    const rows = await loadWithItems(this.database.client).byUser(userId);
    return rows.map(toDomain);
  }

  public async findById(id: string): Promise<Order | null> {
    const row = await loadWithItems(this.database.client).one(id);
    return row ? toDomain(row) : null;
  }

  public async create(order: NewOrder, actor: string): Promise<Order> {
    const id = await this.database.transaction(async () => {
      const db = this.database.client;
      const [{ next }] = (
        await db.execute(sql`select nextval('order_number_seq') as next`)
      ).rows as {
        next: string;
      }[];

      const [created] = await db
        .insert(orders)
        .values({
          number: `${ORDER_NUMBER_PREFIX}${next}`,
          customerId: order.customerId,
          userId: order.userId,
          status: order.status,
          subtotal: order.subtotal,
          discount: order.discount,
          promoCodeId: order.promo?.codeId ?? null,
          promoCode: order.promo?.code ?? null,
          promoDiscount: order.promo?.discount ?? 0,
          tax: order.tax,
          total: order.total,
          shippingCost: order.shipping?.cost ?? 0,
          shipping: order.shipping?.details ?? null,
          paymentMethod: order.payment?.method ?? null,
          paymentTransactionId: order.payment?.transactionId ?? null,
          payerEmail: order.payment?.payerEmail ?? null,
          contactChannel: order.payment?.contactChannel ?? null,
          paymentPagoMovil: order.payment?.pagoMovil ?? null,
          stockReserved: order.stockReserved,
          createdBy: actor,
          updatedBy: actor,
        })
        .returning({ id: orders.id });

      if (order.items.length) {
        await db.insert(orderItems).values(itemRows(created.id, order.items));
      }
      return created.id;
    });
    return (await this.findById(id)) as Order;
  }

  public async update(
    id: string,
    update: OrderUpdate,
    actor: string,
  ): Promise<Order | null> {
    const found = await this.database.transaction(async () => {
      const db = this.database.client;
      const rows = await db
        .update(orders)
        .set({
          customerId: update.customerId,
          status: update.status,
          subtotal: update.subtotal,
          discount: update.discount,
          ...(update.promoDiscount !== undefined
            ? { promoDiscount: update.promoDiscount }
            : {}),
          tax: update.tax,
          total: update.total,
          stockReserved: update.stockReserved,
          updatedBy: actor,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, id))
        .returning({ id: orders.id });
      if (!rows.length) {
        return false;
      }
      await db.delete(orderItems).where(eq(orderItems.orderId, id));
      if (update.items.length) {
        await db.insert(orderItems).values(itemRows(id, update.items));
      }
      return true;
    });
    return found ? this.findById(id) : null;
  }

  public async listDeliveredWith(userId: string, productId: string): Promise<Order[]> {
    const rows = await this.database.client
      .selectDistinct({ id: orders.id, createdAt: orders.createdAt })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .innerJoin(variants, eq(variants.id, orderItems.variantId))
      .where(and(eq(orders.userId, userId), eq(orders.status, 'delivered'), eq(variants.productId, productId)))
      .orderBy(asc(orders.createdAt));
    const found = await Promise.all(rows.map((row) => this.findById(row.id)));
    return found.filter((order): order is Order => order !== null);
  }

  public async markDelivered(id: string, actor: string): Promise<boolean> {
    const rows = await this.database.client
      .update(orders)
      .set({ status: 'delivered', updatedBy: actor, updatedAt: new Date() })
      .where(and(eq(orders.id, id), eq(orders.status, 'shipped')))
      .returning({ id: orders.id });
    return rows.length > 0;
  }

  public async findInvoiceKey(id: string): Promise<string | null> {
    const [row] = await this.database.client
      .select({ key: orders.invoiceKey })
      .from(orders)
      .where(eq(orders.id, id))
      .limit(1);
    return row?.key ?? null;
  }

  public async saveInvoiceKey(id: string, key: string): Promise<void> {
    await this.database.client
      .update(orders)
      .set({ invoiceKey: key })
      .where(eq(orders.id, id));
  }
}
