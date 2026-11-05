import { Injectable } from '@nestjs/common';
import { and, count, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { Database } from '../../../database/database.service.js';
import { categories, customers, orders, products, variants } from '../../../database/schema.js';
import { DashboardRepository, DashboardStats, LOW_STOCK_THRESHOLD } from '../domain/dashboard.js';

@Injectable()
export class DrizzleDashboardRepository extends DashboardRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async getStats(): Promise<DashboardStats> {
    const db = this.database.client;
    const [productCount] = await db.select({ value: count() }).from(products).where(isNull(products.deletedAt));
    const [categoryCount] = await db.select({ value: count() }).from(categories).where(isNull(categories.deletedAt));
    const [customerCount] = await db.select({ value: count() }).from(customers).where(isNull(customers.deletedAt));
    const [orderCount] = await db.select({ value: count() }).from(orders);
    const [revenue] = await db
      .select({ value: sql<number>`coalesce(sum(${orders.total}), 0)::float8` })
      .from(orders)
      .where(inArray(orders.status, ['paid', 'shipped', 'delivered']));
    const [lowStock] = await db
      .select({ value: count() })
      .from(variants)
      .where(
        and(isNull(variants.deletedAt), eq(variants.active, true), lt(variants.stock, LOW_STOCK_THRESHOLD)),
      );

    return {
      products: productCount.value,
      categories: categoryCount.value,
      customers: customerCount.value,
      orders: orderCount.value,
      revenue: revenue.value,
      lowStockVariants: lowStock.value,
    };
  }
}
