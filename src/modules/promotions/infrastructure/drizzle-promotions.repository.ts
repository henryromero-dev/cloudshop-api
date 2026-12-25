import { Injectable } from '@nestjs/common';
import {
  SQL,
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { fromCents, toCents } from '../../../common/domain/money.js';
import { Page, PageRequest, offsetOf } from '../../../common/domain/page.js';
import { Database } from '../../../database/database.service.js';
import {
  orders,
  promoCodes,
  promoRedemptions,
  promoterPayouts,
  promoters,
  users,
} from '../../../database/schema.js';
import {
  NewPromoRedemption,
  PayoutFilter,
  PromoCode,
  PromoCodeRepository,
  PromoCodeWriteData,
  PromoRedemption,
  PromoRedemptionRepository,
  Promoter,
  PromoterPayout,
  PromoterPayoutRepository,
  PromoterRepository,
  PromoterStats,
  PromoterSummary,
  PromoterWriteData,
  RedemptionFilter,
  RedemptionStatus,
} from '../domain/promotion.js';

const EMPTY_STATS: PromoterStats = {
  pendingAmount: 0,
  approvedAmount: 0,
  paidAmount: 0,
  totalEarned: 0,
  totalRedemptions: 0,
  codesCount: 0,
};

@Injectable()
export class DrizzlePromoterRepository extends PromoterRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async list(request: PageRequest): Promise<Page<PromoterSummary>> {
    const db = this.database.client;
    const rows = await db
      .select({
        promoter: promoters,
        username: users.username,
      })
      .from(promoters)
      .leftJoin(users, eq(users.id, promoters.userId))
      .where(isNull(promoters.deletedAt))
      .orderBy(desc(promoters.createdAt))
      .limit(request.pageSize)
      .offset(offsetOf(request));

    const [{ total }] = await db
      .select({ total: count() })
      .from(promoters)
      .where(isNull(promoters.deletedAt));

    const ids = rows.map((row) => row.promoter.id);
    const statsById = await this.loadStats(ids);

    return {
      items: rows.map((row) => ({
        ...this.toDomain(row.promoter, row.username),
        stats: statsById.get(row.promoter.id) ?? { ...EMPTY_STATS },
      })),
      total,
      page: request.page,
      pageSize: request.pageSize,
    };
  }

  public async listAll(): Promise<Promoter[]> {
    const rows = await this.database.client
      .select({ promoter: promoters, username: users.username })
      .from(promoters)
      .leftJoin(users, eq(users.id, promoters.userId))
      .where(isNull(promoters.deletedAt))
      .orderBy(asc(promoters.name));
    return rows.map((row) => this.toDomain(row.promoter, row.username));
  }

  public async findById(id: string): Promise<Promoter | null> {
    const [row] = await this.database.client
      .select({ promoter: promoters, username: users.username })
      .from(promoters)
      .leftJoin(users, eq(users.id, promoters.userId))
      .where(and(eq(promoters.id, id), isNull(promoters.deletedAt)))
      .limit(1);
    return row ? this.toDomain(row.promoter, row.username) : null;
  }

  public async findSummaryById(id: string): Promise<PromoterSummary | null> {
    const promoter = await this.findById(id);
    if (!promoter) {
      return null;
    }
    const stats = await this.loadStats([id]);
    return { ...promoter, stats: stats.get(id) ?? { ...EMPTY_STATS } };
  }

  public async findByUserId(userId: string): Promise<Promoter | null> {
    const [row] = await this.database.client
      .select({ promoter: promoters, username: users.username })
      .from(promoters)
      .leftJoin(users, eq(users.id, promoters.userId))
      .where(and(eq(promoters.userId, userId), isNull(promoters.deletedAt)))
      .limit(1);
    return row ? this.toDomain(row.promoter, row.username) : null;
  }

  public async existsByUserId(userId: string): Promise<boolean> {
    const [row] = await this.database.client
      .select({ id: promoters.id })
      .from(promoters)
      .where(and(eq(promoters.userId, userId), isNull(promoters.deletedAt)))
      .limit(1);
    return Boolean(row);
  }

  public async create(
    data: PromoterWriteData,
    actor: string,
  ): Promise<Promoter> {
    const [created] = await this.database.client
      .insert(promoters)
      .values({ ...data, createdBy: actor, updatedBy: actor })
      .returning({ id: promoters.id });
    return (await this.findById(created.id)) as Promoter;
  }

  public async update(
    id: string,
    data: PromoterWriteData,
    actor: string,
  ): Promise<Promoter | null> {
    const rows = await this.database.client
      .update(promoters)
      .set({ ...data, updatedBy: actor, updatedAt: new Date() })
      .where(and(eq(promoters.id, id), isNull(promoters.deletedAt)))
      .returning({ id: promoters.id });
    return rows.length ? this.findById(id) : null;
  }

  public async delete(id: string, actor: string): Promise<boolean> {
    const rows = await this.database.client
      .update(promoters)
      .set({ deletedAt: new Date(), updatedBy: actor, updatedAt: new Date() })
      .where(and(eq(promoters.id, id), isNull(promoters.deletedAt)))
      .returning({ id: promoters.id });
    return rows.length > 0;
  }

  private async loadStats(ids: string[]): Promise<Map<string, PromoterStats>> {
    const map = new Map<string, PromoterStats>();
    if (!ids.length) {
      return map;
    }
    for (const id of ids) {
      map.set(id, { ...EMPTY_STATS });
    }

    const db = this.database.client;
    const redemptionRows = await db
      .select({
        promoterId: promoRedemptions.promoterId,
        status: promoRedemptions.status,
        commissionAmount: promoRedemptions.commissionAmount,
      })
      .from(promoRedemptions)
      .where(inArray(promoRedemptions.promoterId, ids));

    const codeRows = await db
      .select({
        promoterId: promoCodes.promoterId,
        total: count(),
      })
      .from(promoCodes)
      .where(and(inArray(promoCodes.promoterId, ids), isNull(promoCodes.deletedAt)))
      .groupBy(promoCodes.promoterId);

    const centsMap = new Map<
      string,
      { pending: number; approved: number; paid: number; count: number }
    >();
    for (const id of ids) {
      centsMap.set(id, { pending: 0, approved: 0, paid: 0, count: 0 });
    }
    for (const row of redemptionRows) {
      if (!row.promoterId) continue;
      const entry = centsMap.get(row.promoterId);
      if (!entry) continue;
      if (row.status === RedemptionStatus.Cancelled) continue;
      const cents = toCents(row.commissionAmount);
      if (row.status === RedemptionStatus.Pending) {
        entry.pending += cents;
        entry.count += 1;
      } else if (row.status === RedemptionStatus.Approved) {
        entry.approved += cents;
        entry.count += 1;
      } else if (row.status === RedemptionStatus.Paid) {
        entry.paid += cents;
        entry.count += 1;
      }
    }

    const codesCount = new Map(
      codeRows.flatMap((row) =>
        row.promoterId ? [[row.promoterId, row.total] as const] : [],
      ),
    );

    for (const id of ids) {
      const entry = centsMap.get(id)!;
      map.set(id, {
        pendingAmount: fromCents(entry.pending),
        approvedAmount: fromCents(entry.approved),
        paidAmount: fromCents(entry.paid),
        totalEarned: fromCents(entry.pending + entry.approved + entry.paid),
        totalRedemptions: entry.count,
        codesCount: codesCount.get(id) ?? 0,
      });
    }
    return map;
  }

  private toDomain(
    row: typeof promoters.$inferSelect,
    username: string | null,
  ): Promoter {
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      userId: row.userId,
      linkedUsername: username,
      defaultCommissionRate: row.defaultCommissionRate,
      payoutMethod: row.payoutMethod,
      payoutDetails: row.payoutDetails,
      notes: row.notes,
      active: row.active,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      createdBy: row.createdBy,
      updatedBy: row.updatedBy,
    };
  }
}

@Injectable()
export class DrizzlePromoCodeRepository extends PromoCodeRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async list(
    request: PageRequest & { promoterId?: string },
  ): Promise<Page<PromoCode>> {
    const db = this.database.client;
    const whereClause = request.promoterId
      ? and(
          isNull(promoCodes.deletedAt),
          eq(promoCodes.promoterId, request.promoterId),
        )
      : isNull(promoCodes.deletedAt);

    const rows = await db
      .select({
        code: promoCodes,
        promoterName: promoters.name,
        promoterRate: promoters.defaultCommissionRate,
      })
      .from(promoCodes)
      .leftJoin(promoters, eq(promoters.id, promoCodes.promoterId))
      .where(whereClause)
      .orderBy(desc(promoCodes.createdAt))
      .limit(request.pageSize)
      .offset(offsetOf(request));

    const [{ total }] = await db
      .select({ total: count() })
      .from(promoCodes)
      .where(whereClause);

    return {
      items: rows.map((row) =>
        this.toDomain(row.code, row.promoterName, row.promoterRate),
      ),
      total,
      page: request.page,
      pageSize: request.pageSize,
    };
  }

  public async listByPromoter(promoterId: string): Promise<PromoCode[]> {
    const rows = await this.database.client
      .select({
        code: promoCodes,
        promoterName: promoters.name,
        promoterRate: promoters.defaultCommissionRate,
      })
      .from(promoCodes)
      .leftJoin(promoters, eq(promoters.id, promoCodes.promoterId))
      .where(
        and(eq(promoCodes.promoterId, promoterId), isNull(promoCodes.deletedAt)),
      )
      .orderBy(desc(promoCodes.createdAt));

    return rows.map((row) =>
      this.toDomain(row.code, row.promoterName, row.promoterRate),
    );
  }

  public async findById(id: string): Promise<PromoCode | null> {
    const [row] = await this.database.client
      .select({
        code: promoCodes,
        promoterName: promoters.name,
        promoterRate: promoters.defaultCommissionRate,
      })
      .from(promoCodes)
      .leftJoin(promoters, eq(promoters.id, promoCodes.promoterId))
      .where(and(eq(promoCodes.id, id), isNull(promoCodes.deletedAt)))
      .limit(1);
    return row
      ? this.toDomain(row.code, row.promoterName, row.promoterRate)
      : null;
  }

  public async findByCode(code: string): Promise<PromoCode | null> {
    const [row] = await this.database.client
      .select({
        code: promoCodes,
        promoterName: promoters.name,
        promoterRate: promoters.defaultCommissionRate,
      })
      .from(promoCodes)
      .leftJoin(promoters, eq(promoters.id, promoCodes.promoterId))
      .where(
        and(
          sql`upper(${promoCodes.code}) = upper(${code})`,
          isNull(promoCodes.deletedAt),
        ),
      )
      .limit(1);
    return row
      ? this.toDomain(row.code, row.promoterName, row.promoterRate)
      : null;
  }

  public async create(
    data: PromoCodeWriteData,
    actor: string,
  ): Promise<PromoCode> {
    const [created] = await this.database.client
      .insert(promoCodes)
      .values({ ...data, createdBy: actor, updatedBy: actor })
      .returning({ id: promoCodes.id });
    return (await this.findById(created.id)) as PromoCode;
  }

  public async update(
    id: string,
    data: PromoCodeWriteData,
    actor: string,
  ): Promise<PromoCode | null> {
    const rows = await this.database.client
      .update(promoCodes)
      .set({ ...data, updatedBy: actor, updatedAt: new Date() })
      .where(and(eq(promoCodes.id, id), isNull(promoCodes.deletedAt)))
      .returning({ id: promoCodes.id });
    return rows.length ? this.findById(id) : null;
  }

  public async delete(id: string, actor: string): Promise<boolean> {
    const rows = await this.database.client
      .update(promoCodes)
      .set({ deletedAt: new Date(), updatedBy: actor, updatedAt: new Date() })
      .where(and(eq(promoCodes.id, id), isNull(promoCodes.deletedAt)))
      .returning({ id: promoCodes.id });
    return rows.length > 0;
  }

  public async incrementUsesIfAvailable(id: string): Promise<boolean> {
    const rows = await this.database.client
      .update(promoCodes)
      .set({ usesCount: sql`${promoCodes.usesCount} + 1` })
      .where(
        and(
          eq(promoCodes.id, id),
          isNull(promoCodes.deletedAt),
          or(
            isNull(promoCodes.maxUses),
            sql`${promoCodes.usesCount} < ${promoCodes.maxUses}`,
          ),
        ),
      )
      .returning({ id: promoCodes.id });
    return rows.length > 0;
  }

  public async incrementUses(id: string): Promise<void> {
    await this.database.client
      .update(promoCodes)
      .set({ usesCount: sql`${promoCodes.usesCount} + 1` })
      .where(eq(promoCodes.id, id));
  }

  public async decrementUses(id: string): Promise<void> {
    await this.database.client
      .update(promoCodes)
      .set({ usesCount: sql`GREATEST(${promoCodes.usesCount} - 1, 0)` })
      .where(eq(promoCodes.id, id));
  }

  private toDomain(
    row: typeof promoCodes.$inferSelect,
    promoterName: string | null,
    promoterRate: number | null,
  ): PromoCode {
    return {
      id: row.id,
      code: row.code,
      description: row.description,
      promoterId: row.promoterId,
      promoterName,
      discountType: row.discountType,
      discountValue: row.discountValue,
      maxDiscount: row.maxDiscount,
      minOrderAmount: row.minOrderAmount,
      commissionRate: row.commissionRate,
      effectiveCommissionRate: row.promoterId
        ? (row.commissionRate ?? promoterRate ?? 0)
        : 0,
      maxUses: row.maxUses,
      maxUsesPerCustomer: row.maxUsesPerCustomer,
      usesCount: row.usesCount,
      startsAt: row.startsAt,
      expiresAt: row.expiresAt,
      active: row.active,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      createdBy: row.createdBy,
      updatedBy: row.updatedBy,
    };
  }
}

@Injectable()
export class DrizzlePromoRedemptionRepository extends PromoRedemptionRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async list(filter: RedemptionFilter): Promise<Page<PromoRedemption>> {
    const db = this.database.client;
    const conditions: SQL[] = [];
    if (filter.promoterId) {
      conditions.push(eq(promoRedemptions.promoterId, filter.promoterId));
    }
    if (filter.promoCodeId) {
      conditions.push(eq(promoRedemptions.promoCodeId, filter.promoCodeId));
    }
    if (filter.status) {
      conditions.push(eq(promoRedemptions.status, filter.status));
    }
    const whereClause = conditions.length ? and(...conditions) : undefined;

    const rows = await db
      .select({
        redemption: promoRedemptions,
        orderNumber: orders.number,
        orderStatus: orders.status,
        orderTotal: orders.total,
        promoterName: promoters.name,
        payoutReference: promoterPayouts.reference,
      })
      .from(promoRedemptions)
      .innerJoin(orders, eq(orders.id, promoRedemptions.orderId))
      .leftJoin(promoters, eq(promoters.id, promoRedemptions.promoterId))
      .leftJoin(
        promoterPayouts,
        eq(promoterPayouts.id, promoRedemptions.payoutId),
      )
      .where(whereClause)
      .orderBy(desc(promoRedemptions.createdAt))
      .limit(filter.pageSize)
      .offset(offsetOf(filter));

    const [{ total }] = await db
      .select({ total: count() })
      .from(promoRedemptions)
      .where(whereClause);

    return {
      items: rows.map((row) => this.toDomain(row)),
      total,
      page: filter.page,
      pageSize: filter.pageSize,
    };
  }

  public async listByPromoter(promoterId: string): Promise<PromoRedemption[]> {
    const rows = await this.database.client
      .select({
        redemption: promoRedemptions,
        orderNumber: orders.number,
        orderStatus: orders.status,
        orderTotal: orders.total,
        promoterName: promoters.name,
        payoutReference: promoterPayouts.reference,
      })
      .from(promoRedemptions)
      .innerJoin(orders, eq(orders.id, promoRedemptions.orderId))
      .leftJoin(promoters, eq(promoters.id, promoRedemptions.promoterId))
      .leftJoin(
        promoterPayouts,
        eq(promoterPayouts.id, promoRedemptions.payoutId),
      )
      .where(eq(promoRedemptions.promoterId, promoterId))
      .orderBy(desc(promoRedemptions.createdAt));

    return rows.map((row) => this.toDomain(row));
  }

  public async findById(id: string): Promise<PromoRedemption | null> {
    const [row] = await this.database.client
      .select({
        redemption: promoRedemptions,
        orderNumber: orders.number,
        orderStatus: orders.status,
        orderTotal: orders.total,
        promoterName: promoters.name,
        payoutReference: promoterPayouts.reference,
      })
      .from(promoRedemptions)
      .innerJoin(orders, eq(orders.id, promoRedemptions.orderId))
      .leftJoin(promoters, eq(promoters.id, promoRedemptions.promoterId))
      .leftJoin(
        promoterPayouts,
        eq(promoterPayouts.id, promoRedemptions.payoutId),
      )
      .where(eq(promoRedemptions.id, id))
      .limit(1);
    return row ? this.toDomain(row) : null;
  }

  public async findByOrderId(orderId: string): Promise<PromoRedemption | null> {
    const [row] = await this.database.client
      .select({
        redemption: promoRedemptions,
        orderNumber: orders.number,
        orderStatus: orders.status,
        orderTotal: orders.total,
        promoterName: promoters.name,
        payoutReference: promoterPayouts.reference,
      })
      .from(promoRedemptions)
      .innerJoin(orders, eq(orders.id, promoRedemptions.orderId))
      .leftJoin(promoters, eq(promoters.id, promoRedemptions.promoterId))
      .leftJoin(
        promoterPayouts,
        eq(promoterPayouts.id, promoRedemptions.payoutId),
      )
      .where(eq(promoRedemptions.orderId, orderId))
      .limit(1);
    return row ? this.toDomain(row) : null;
  }

  public async countActiveForCustomer(
    promoCodeId: string,
    customer: { userId?: string | null; email?: string | null },
  ): Promise<number> {
    const matchers: SQL[] = [];
    if (customer.userId) {
      matchers.push(eq(promoRedemptions.userId, customer.userId));
    }
    const normalizedEmail = customer.email?.trim().toLowerCase();
    if (normalizedEmail) {
      matchers.push(
        sql`lower(${promoRedemptions.customerEmail}) = ${normalizedEmail}`,
      );
    }
    if (!matchers.length) {
      return 0;
    }

    const [{ total }] = await this.database.client
      .select({ total: count() })
      .from(promoRedemptions)
      .where(
        and(
          eq(promoRedemptions.promoCodeId, promoCodeId),
          ne(promoRedemptions.status, RedemptionStatus.Cancelled),
          or(...matchers),
        ),
      );
    return total;
  }

  public async create(
    data: NewPromoRedemption,
    actor: string,
  ): Promise<PromoRedemption> {
    const [created] = await this.database.client
      .insert(promoRedemptions)
      .values({ ...data, createdBy: actor, updatedBy: actor })
      .returning({ id: promoRedemptions.id });
    return (await this.findById(created.id)) as PromoRedemption;
  }

  public async updateAmounts(
    id: string,
    amounts: {
      discountAmount: number;
      commissionableAmount: number;
      commissionAmount: number;
    },
    actor: string,
  ): Promise<void> {
    await this.database.client
      .update(promoRedemptions)
      .set({
        discountAmount: amounts.discountAmount,
        commissionableAmount: amounts.commissionableAmount,
        commissionAmount: amounts.commissionAmount,
        updatedBy: actor,
        updatedAt: new Date(),
      })
      .where(eq(promoRedemptions.id, id));
  }

  public async approveByOrderId(orderId: string, actor: string): Promise<boolean> {
    const now = new Date();
    const rows = await this.database.client
      .update(promoRedemptions)
      .set({
        status: RedemptionStatus.Approved,
        approvedAt: now,
        updatedBy: actor,
        updatedAt: now,
      })
      .where(
        and(
          eq(promoRedemptions.orderId, orderId),
          eq(promoRedemptions.status, RedemptionStatus.Pending),
        ),
      )
      .returning({ id: promoRedemptions.id });
    return rows.length > 0;
  }

  public async approveById(id: string, actor: string): Promise<boolean> {
    const now = new Date();
    const rows = await this.database.client
      .update(promoRedemptions)
      .set({
        status: RedemptionStatus.Approved,
        approvedAt: now,
        updatedBy: actor,
        updatedAt: now,
      })
      .where(
        and(
          eq(promoRedemptions.id, id),
          eq(promoRedemptions.status, RedemptionStatus.Pending),
        ),
      )
      .returning({ id: promoRedemptions.id });
    return rows.length > 0;
  }

  public async cancelByOrderId(
    orderId: string,
    reason: string,
    actor: string,
  ): Promise<string | null> {
    const now = new Date();
    const rows = await this.database.client
      .update(promoRedemptions)
      .set({
        status: RedemptionStatus.Cancelled,
        statusReason: reason,
        cancelledAt: now,
        updatedBy: actor,
        updatedAt: now,
      })
      .where(
        and(
          eq(promoRedemptions.orderId, orderId),
          inArray(promoRedemptions.status, [
            RedemptionStatus.Pending,
            RedemptionStatus.None,
          ]),
        ),
      )
      .returning({ promoCodeId: promoRedemptions.promoCodeId });
    return rows[0]?.promoCodeId ?? null;
  }

  public async cancelById(
    id: string,
    reason: string,
    actor: string,
  ): Promise<string | null> {
    const now = new Date();
    const rows = await this.database.client
      .update(promoRedemptions)
      .set({
        status: RedemptionStatus.Cancelled,
        statusReason: reason,
        cancelledAt: now,
        updatedBy: actor,
        updatedAt: now,
      })
      .where(
        and(
          eq(promoRedemptions.id, id),
          inArray(promoRedemptions.status, [
            RedemptionStatus.Pending,
            RedemptionStatus.Approved,
          ]),
        ),
      )
      .returning({ promoCodeId: promoRedemptions.promoCodeId });
    return rows[0]?.promoCodeId ?? null;
  }

  public async lockApprovedForPayout(
    promoterId: string,
    redemptionIds?: string[],
  ): Promise<{ id: string; commissionAmount: number }[]> {
    const conditions: SQL[] = [
      eq(promoRedemptions.promoterId, promoterId),
      eq(promoRedemptions.status, RedemptionStatus.Approved),
      isNull(promoRedemptions.payoutId),
    ];
    if (redemptionIds?.length) {
      conditions.push(inArray(promoRedemptions.id, redemptionIds));
    }

    const rows = await this.database.client
      .select({
        id: promoRedemptions.id,
        commissionAmount: promoRedemptions.commissionAmount,
      })
      .from(promoRedemptions)
      .where(and(...conditions))
      .for('update');
    return rows;
  }

  public async markPaid(
    ids: string[],
    payoutId: string,
    paidAt: Date,
    actor: string,
  ): Promise<void> {
    if (!ids.length) {
      return;
    }
    await this.database.client
      .update(promoRedemptions)
      .set({
        status: RedemptionStatus.Paid,
        payoutId,
        paidAt,
        updatedBy: actor,
        updatedAt: paidAt,
      })
      .where(inArray(promoRedemptions.id, ids));
  }

  private toDomain(row: {
    redemption: typeof promoRedemptions.$inferSelect;
    orderNumber: string;
    orderStatus: string;
    orderTotal: number;
    promoterName: string | null;
    payoutReference: string | null;
  }): PromoRedemption {
    const r = row.redemption;
    return {
      id: r.id,
      promoCodeId: r.promoCodeId,
      promoterId: r.promoterId,
      promoterName: row.promoterName,
      orderId: r.orderId,
      orderNumber: row.orderNumber,
      orderStatus: row.orderStatus,
      orderTotal: row.orderTotal,
      userId: r.userId,
      customerEmail: r.customerEmail,
      codeSnapshot: r.codeSnapshot,
      discountType: r.discountType,
      discountValue: r.discountValue,
      maxDiscount: r.maxDiscount,
      discountAmount: r.discountAmount,
      commissionableAmount: r.commissionableAmount,
      commissionRate: r.commissionRate,
      commissionAmount: r.commissionAmount,
      status: r.status,
      statusReason: r.statusReason,
      approvedAt: r.approvedAt,
      paidAt: r.paidAt,
      cancelledAt: r.cancelledAt,
      payoutId: r.payoutId,
      payoutReference: row.payoutReference,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      createdBy: r.createdBy,
      updatedBy: r.updatedBy,
    };
  }
}

@Injectable()
export class DrizzlePromoterPayoutRepository extends PromoterPayoutRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async list(filter: PayoutFilter): Promise<Page<PromoterPayout>> {
    const db = this.database.client;
    const whereClause = filter.promoterId
      ? eq(promoterPayouts.promoterId, filter.promoterId)
      : undefined;

    const rows = await db
      .select({
        payout: promoterPayouts,
        promoterName: promoters.name,
      })
      .from(promoterPayouts)
      .innerJoin(promoters, eq(promoters.id, promoterPayouts.promoterId))
      .where(whereClause)
      .orderBy(desc(promoterPayouts.paidAt))
      .limit(filter.pageSize)
      .offset(offsetOf(filter));

    const [{ total }] = await db
      .select({ total: count() })
      .from(promoterPayouts)
      .where(whereClause);

    const counts = await this.loadRedemptionCounts(
      rows.map((row) => row.payout.id),
    );

    return {
      items: rows.map((row) =>
        this.toDomain(row.payout, row.promoterName, counts.get(row.payout.id) ?? 0),
      ),
      total,
      page: filter.page,
      pageSize: filter.pageSize,
    };
  }

  public async listByPromoter(promoterId: string): Promise<PromoterPayout[]> {
    const rows = await this.database.client
      .select({
        payout: promoterPayouts,
        promoterName: promoters.name,
      })
      .from(promoterPayouts)
      .innerJoin(promoters, eq(promoters.id, promoterPayouts.promoterId))
      .where(eq(promoterPayouts.promoterId, promoterId))
      .orderBy(desc(promoterPayouts.paidAt));

    const counts = await this.loadRedemptionCounts(
      rows.map((row) => row.payout.id),
    );
    return rows.map((row) =>
      this.toDomain(row.payout, row.promoterName, counts.get(row.payout.id) ?? 0),
    );
  }

  public async create(
    data: {
      promoterId: string;
      amount: number;
      method: PromoterPayout['method'];
      reference: string;
      notes: string;
      paidAt: Date;
    },
    actor: string,
  ): Promise<PromoterPayout> {
    const [created] = await this.database.client
      .insert(promoterPayouts)
      .values({ ...data, createdBy: actor, updatedBy: actor })
      .returning();

    const [promoterRow] = await this.database.client
      .select({ name: promoters.name })
      .from(promoters)
      .where(eq(promoters.id, data.promoterId))
      .limit(1);

    return this.toDomain(created, promoterRow?.name ?? '', 0);
  }

  private async loadRedemptionCounts(
    payoutIds: string[],
  ): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (!payoutIds.length) {
      return map;
    }
    const rows = await this.database.client
      .select({
        payoutId: promoRedemptions.payoutId,
        total: count(),
      })
      .from(promoRedemptions)
      .where(inArray(promoRedemptions.payoutId, payoutIds))
      .groupBy(promoRedemptions.payoutId);
    for (const row of rows) {
      if (row.payoutId) {
        map.set(row.payoutId, row.total);
      }
    }
    return map;
  }

  private toDomain(
    row: typeof promoterPayouts.$inferSelect,
    promoterName: string,
    redemptionsCount: number,
  ): PromoterPayout {
    return {
      id: row.id,
      promoterId: row.promoterId,
      promoterName,
      amount: row.amount,
      method: row.method,
      reference: row.reference,
      notes: row.notes,
      paidAt: row.paidAt,
      redemptionsCount,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      createdBy: row.createdBy,
      updatedBy: row.updatedBy,
    };
  }
}
