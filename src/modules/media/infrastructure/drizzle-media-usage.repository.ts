import { Injectable } from '@nestjs/common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { imageUrlFor } from '../../../common/domain/media.js';
import { Database } from '../../../database/database.service.js';
import {
  categories,
  magazinePages,
  orderItems,
  products,
  variants,
} from '../../../database/schema.js';
import { MediaUsage } from '../domain/media-usage.js';

@Injectable()
export class DrizzleMediaUsage extends MediaUsage {
  constructor(private readonly database: Database) {
    super();
  }

  public async isReferenced(key: string): Promise<boolean> {
    const url = imageUrlFor(key);
    const db = this.database.client;

    // Retired (soft-deleted) rows no longer count; order lines always do, because they keep showing the picture.
    const checks = [
      () =>
        db
          .select({ id: categories.id })
          .from(categories)
          .where(and(isNull(categories.deletedAt), eq(categories.image, url)))
          .limit(1),
      () =>
        db
          .select({ id: products.id })
          .from(products)
          .where(and(isNull(products.deletedAt), eq(products.mainImage, url)))
          .limit(1),
      () =>
        db
          .select({ id: variants.id })
          .from(variants)
          .where(and(isNull(variants.deletedAt), eq(variants.image, url)))
          .limit(1),
      () =>
        db
          .select({ id: orderItems.id })
          .from(orderItems)
          .where(eq(orderItems.image, url))
          .limit(1),
      () =>
        db
          .select({ id: magazinePages.id })
          .from(magazinePages)
          .where(sql`${magazinePages.doc}::text like ${`%${url}%`}`)
          .limit(1),
    ];
    for (const check of checks) {
      if ((await check()).length > 0) {
        return true;
      }
    }
    return false;
  }
}
