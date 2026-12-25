import { Injectable } from '@nestjs/common';
import { fromCents, toCents } from '../../../common/domain/money.js';
import { Page, PageRequest } from '../../../common/domain/page.js';
import { UnitOfWork } from '../../../common/domain/unit-of-work.js';
import {
  BusinessRuleError,
  ConflictError,
  EntityNotFoundError,
} from '../../../common/errors/domain.errors.js';
import { UserRepository } from '../../auth/domain/user.repository.js';
import { PromoterNotificationsService } from './promoter-notifications.service.js';
import {
  PROMO_CODE_PATTERN,
  PromoDiscountType,
  calculateCommission,
  calculatePromoDiscount,
  normalizePromoCode,
} from '../domain/promo-math.js';
import {
  AppliedPromoSnapshot,
  PayoutFilter,
  PayoutMethod,
  PromoCode,
  PromoCodeRepository,
  PromoRedemption,
  PromoRedemptionRepository,
  Promoter,
  PromoterDashboard,
  PromoterPayout,
  PromoterPayoutRepository,
  PromoterReferralRedemption,
  PromoterRepository,
  PromoterSummary,
  RedemptionFilter,
  RedemptionStatus,
} from '../domain/promotion.js';

export interface EvaluatePromoInput {
  code: string;
  itemTotal: number;
  userId?: string | null;
  customerEmail?: string | null;
}

export interface RecordRedemptionInput {
  snapshot: AppliedPromoSnapshot;
  orderId: string;
  itemTotal: number;
  userId: string | null;
  customerEmail: string;
  actor: string;
  /** False when an external payment (PayPal / Binance) has already captured the customer's money. */
  enforceLimit: boolean;
}

export interface SavePromoterCommand {
  name: string;
  email: string;
  userLogin?: string | null;
  defaultCommissionRate: number;
  payoutMethod?: PayoutMethod | null;
  payoutDetails?: string;
  notes?: string;
  active: boolean;
}

export interface SavePromoCodeCommand {
  code: string;
  description?: string;
  promoterId?: string | null;
  discountType: PromoDiscountType;
  discountValue: number;
  maxDiscount?: number | null;
  minOrderAmount?: number | null;
  commissionRate?: number | null;
  maxUses?: number | null;
  maxUsesPerCustomer?: number | null;
  startsAt?: Date | null;
  expiresAt?: Date | null;
  active: boolean;
}

export interface CreatePayoutCommand {
  promoterId: string;
  redemptionIds?: string[];
  method: PayoutMethod;
  reference?: string;
  notes?: string;
}

@Injectable()
export class PromotionsService {
  constructor(
    private readonly promoters: PromoterRepository,
    private readonly codes: PromoCodeRepository,
    private readonly redemptions: PromoRedemptionRepository,
    private readonly payouts: PromoterPayoutRepository,
    private readonly users: UserRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly notifications?: PromoterNotificationsService,
  ) {}

  public async evaluateForCheckout(
    input: EvaluatePromoInput,
  ): Promise<AppliedPromoSnapshot> {
    const normalized = normalizePromoCode(input.code);
    if (!PROMO_CODE_PATTERN.test(normalized)) {
      throw new BusinessRuleError(
        'Promo code was not found',
        'promo_code_not_found',
      );
    }

    const promo = await this.codes.findByCode(normalized);
    if (!promo) {
      throw new BusinessRuleError(
        'Promo code was not found',
        'promo_code_not_found',
      );
    }
    if (!promo.active) {
      throw new BusinessRuleError(
        'Promo code is not active',
        'promo_code_inactive',
      );
    }

    let promoter: Promoter | null = null;
    if (promo.promoterId) {
      promoter = await this.promoters.findById(promo.promoterId);
      if (!promoter || !promoter.active) {
        throw new BusinessRuleError(
          'Promo code is not active',
          'promo_code_inactive',
        );
      }
      const sameUser = Boolean(
        input.userId && promoter.userId && promoter.userId === input.userId,
      );
      const sameEmail = Boolean(
        input.customerEmail &&
          promoter.email.toLowerCase() ===
            input.customerEmail.trim().toLowerCase(),
      );
      if (sameUser || sameEmail) {
        throw new BusinessRuleError(
          'You cannot use your own referral code',
          'promo_self_referral',
        );
      }
    }

    const now = new Date();
    if (promo.startsAt && now < promo.startsAt) {
      throw new BusinessRuleError(
        'Promo code is not active yet',
        'promo_code_not_started',
      );
    }
    if (promo.expiresAt && now > promo.expiresAt) {
      throw new BusinessRuleError(
        'Promo code has expired',
        'promo_code_expired',
      );
    }
    if (
      promo.minOrderAmount !== null &&
      toCents(input.itemTotal) < toCents(promo.minOrderAmount)
    ) {
      throw new BusinessRuleError(
        `Minimum order amount for this code is ${promo.minOrderAmount}`,
        'promo_code_min_order',
      );
    }
    if (promo.maxUses !== null && promo.usesCount >= promo.maxUses) {
      throw new BusinessRuleError(
        'Promo code usage limit has been reached',
        'promo_code_limit_reached',
      );
    }
    if (
      promo.maxUsesPerCustomer !== null &&
      (input.userId || input.customerEmail)
    ) {
      const used = await this.redemptions.countActiveForCustomer(promo.id, {
        userId: input.userId,
        email: input.customerEmail,
      });
      if (used >= promo.maxUsesPerCustomer) {
        throw new BusinessRuleError(
          'You have already reached the usage limit for this promo code',
          'promo_code_customer_limit_reached',
        );
      }
    }

    const discountAmount = calculatePromoDiscount(input.itemTotal, {
      discountType: promo.discountType,
      discountValue: promo.discountValue,
      maxDiscount: promo.maxDiscount,
    });
    const commissionRate = promoter
      ? (promo.commissionRate ?? promoter.defaultCommissionRate)
      : 0;

    return {
      promoCodeId: promo.id,
      code: promo.code,
      description: promo.description,
      discountType: promo.discountType,
      discountValue: promo.discountValue,
      maxDiscount: promo.maxDiscount,
      discountAmount,
      promoterId: promoter?.id ?? null,
      commissionRate,
    };
  }

  public async recordRedemption(input: RecordRedemptionInput): Promise<void> {
    const { snapshot } = input;
    const normalizedEmail = input.customerEmail.trim().toLowerCase();

    if (input.enforceLimit) {
      const claimed = await this.codes.incrementUsesIfAvailable(
        snapshot.promoCodeId,
      );
      if (!claimed) {
        throw new BusinessRuleError(
          'Promo code usage limit has been reached',
          'promo_code_limit_reached',
        );
      }
      const promo = await this.codes.findById(snapshot.promoCodeId);
      if (promo && promo.maxUsesPerCustomer !== null) {
        const used = await this.redemptions.countActiveForCustomer(promo.id, {
          userId: input.userId,
          email: normalizedEmail,
        });
        if (used >= promo.maxUsesPerCustomer) {
          throw new BusinessRuleError(
            'You have already reached the usage limit for this promo code',
            'promo_code_customer_limit_reached',
          );
        }
      }
    } else {
      await this.codes.incrementUses(snapshot.promoCodeId);
    }

    const commissionableAmount = fromCents(
      Math.max(0, toCents(input.itemTotal) - toCents(snapshot.discountAmount)),
    );
    const commissionAmount = snapshot.promoterId
      ? calculateCommission(commissionableAmount, snapshot.commissionRate)
      : 0;
    const status =
      snapshot.promoterId && snapshot.commissionRate > 0
        ? RedemptionStatus.Pending
        : RedemptionStatus.None;

    await this.redemptions.create(
      {
        promoCodeId: snapshot.promoCodeId,
        promoterId: snapshot.promoterId,
        orderId: input.orderId,
        userId: input.userId,
        customerEmail: normalizedEmail,
        codeSnapshot: snapshot.code,
        discountType: snapshot.discountType,
        discountValue: snapshot.discountValue,
        maxDiscount: snapshot.maxDiscount,
        discountAmount: snapshot.discountAmount,
        commissionableAmount,
        commissionRate: snapshot.commissionRate,
        commissionAmount,
        status,
      },
      input.actor,
    );
  }

  public async recalculateForPendingOrder(
    orderId: string,
    netItemsTotal: number,
    actor: string,
  ): Promise<number> {
    const redemption = await this.redemptions.findByOrderId(orderId);
    if (!redemption) {
      return 0;
    }
    const discountAmount = calculatePromoDiscount(netItemsTotal, {
      discountType: redemption.discountType,
      discountValue: redemption.discountValue,
      maxDiscount: redemption.maxDiscount,
    });
    const commissionableAmount = fromCents(
      Math.max(0, toCents(netItemsTotal) - toCents(discountAmount)),
    );
    const commissionAmount = redemption.promoterId
      ? calculateCommission(commissionableAmount, redemption.commissionRate)
      : 0;

    await this.redemptions.updateAmounts(
      redemption.id,
      { discountAmount, commissionableAmount, commissionAmount },
      actor,
    );
    return discountAmount;
  }

  public async approveForOrder(orderId: string, actor: string): Promise<void> {
    await this.redemptions.approveByOrderId(orderId, actor);
  }

  public async cancelForOrder(orderId: string, actor: string): Promise<void> {
    const promoCodeId = await this.redemptions.cancelByOrderId(
      orderId,
      'order_cancelled',
      actor,
    );
    if (promoCodeId) {
      await this.codes.decrementUses(promoCodeId);
    }
  }

  public findRedemptionByOrderId(
    orderId: string,
  ): Promise<PromoRedemption | null> {
    return this.redemptions.findByOrderId(orderId);
  }

  public async tryNotifySaleForOrder(orderId: string): Promise<void> {
    if (!this.notifications) {
      return;
    }
    const redemption = await this.redemptions.findByOrderId(orderId);
    if (
      !redemption ||
      !redemption.promoterId ||
      redemption.status !== RedemptionStatus.Pending ||
      toCents(redemption.commissionAmount) <= 0
    ) {
      return;
    }
    const promoter = await this.promoters.findById(redemption.promoterId);
    if (!promoter) {
      return;
    }
    await this.notifications.tryNotifyNewCommission({
      promoterEmail: promoter.email,
      promoterName: promoter.name,
      code: redemption.codeSnapshot,
      orderNumber: redemption.orderNumber,
      commissionableAmount: redemption.commissionableAmount,
      commissionRate: redemption.commissionRate,
      commissionAmount: redemption.commissionAmount,
    });
  }

  public listPromoters(request: PageRequest): Promise<Page<PromoterSummary>> {
    return this.promoters.list(request);
  }

  public listAllPromoters(): Promise<Promoter[]> {
    return this.promoters.listAll();
  }

  public async getPromoter(id: string): Promise<PromoterSummary> {
    const promoter = await this.promoters.findSummaryById(id);
    if (!promoter) {
      throw new EntityNotFoundError('Promoter', id);
    }
    return promoter;
  }

  public async createPromoter(
    command: SavePromoterCommand,
    actor: string,
  ): Promise<Promoter> {
    const userId = await this.resolveUserId(command.userLogin, null);
    return this.promoters.create(
      {
        name: command.name.trim(),
        email: command.email.trim().toLowerCase(),
        userId,
        defaultCommissionRate: command.defaultCommissionRate,
        payoutMethod: command.payoutMethod ?? null,
        payoutDetails: command.payoutDetails?.trim() ?? '',
        notes: command.notes?.trim() ?? '',
        active: command.active,
      },
      actor,
    );
  }

  public async updatePromoter(
    id: string,
    command: SavePromoterCommand,
    actor: string,
  ): Promise<Promoter> {
    const existing = await this.promoters.findById(id);
    if (!existing) {
      throw new EntityNotFoundError('Promoter', id);
    }
    const userId = await this.resolveUserId(command.userLogin, id);
    const updated = await this.promoters.update(
      id,
      {
        name: command.name.trim(),
        email: command.email.trim().toLowerCase(),
        userId,
        defaultCommissionRate: command.defaultCommissionRate,
        payoutMethod: command.payoutMethod ?? null,
        payoutDetails: command.payoutDetails?.trim() ?? '',
        notes: command.notes?.trim() ?? '',
        active: command.active,
      },
      actor,
    );
    if (!updated) {
      throw new EntityNotFoundError('Promoter', id);
    }
    return updated;
  }

  public async deletePromoter(id: string, actor: string): Promise<void> {
    if (!(await this.promoters.delete(id, actor))) {
      throw new EntityNotFoundError('Promoter', id);
    }
  }

  public listPromoCodes(
    request: PageRequest & { promoterId?: string },
  ): Promise<Page<PromoCode>> {
    return this.codes.list(request);
  }

  public async getPromoCode(id: string): Promise<PromoCode> {
    const code = await this.codes.findById(id);
    if (!code) {
      throw new EntityNotFoundError('PromoCode', id);
    }
    return code;
  }

  public async createPromoCode(
    command: SavePromoCodeCommand,
    actor: string,
  ): Promise<PromoCode> {
    const data = await this.validatePromoCodeCommand(command);
    return this.codes.create(data, actor);
  }

  public async updatePromoCode(
    id: string,
    command: SavePromoCodeCommand,
    actor: string,
  ): Promise<PromoCode> {
    const data = await this.validatePromoCodeCommand(command);
    const updated = await this.codes.update(id, data, actor);
    if (!updated) {
      throw new EntityNotFoundError('PromoCode', id);
    }
    return updated;
  }

  public async deletePromoCode(id: string, actor: string): Promise<void> {
    if (!(await this.codes.delete(id, actor))) {
      throw new EntityNotFoundError('PromoCode', id);
    }
  }

  public listRedemptions(
    filter: RedemptionFilter,
  ): Promise<Page<PromoRedemption>> {
    return this.redemptions.list(filter);
  }

  public async approveRedemption(id: string, actor: string): Promise<PromoRedemption> {
    const current = await this.redemptions.findById(id);
    if (!current) {
      throw new EntityNotFoundError('PromoRedemption', id);
    }
    if (current.status !== RedemptionStatus.Pending) {
      throw new BusinessRuleError(
        'Only pending redemptions can be approved',
        'invalid_redemption_status',
      );
    }
    const changed = await this.redemptions.approveById(id, actor);
    if (!changed) {
      throw new BusinessRuleError(
        'Only pending redemptions can be approved',
        'invalid_redemption_status',
      );
    }
    return (await this.redemptions.findById(id)) as PromoRedemption;
  }

  public async cancelRedemption(
    id: string,
    reason: string,
    actor: string,
  ): Promise<PromoRedemption> {
    return this.unitOfWork.run(async () => {
      const current = await this.redemptions.findById(id);
      if (!current) {
        throw new EntityNotFoundError('PromoRedemption', id);
      }
      if (
        current.status !== RedemptionStatus.Pending &&
        current.status !== RedemptionStatus.Approved
      ) {
        throw new BusinessRuleError(
          'This redemption cannot be cancelled',
          'invalid_redemption_status',
        );
      }
      const promoCodeId = await this.redemptions.cancelById(
        id,
        reason.trim(),
        actor,
      );
      if (!promoCodeId) {
        throw new BusinessRuleError(
          'This redemption cannot be cancelled',
          'invalid_redemption_status',
        );
      }
      await this.codes.decrementUses(promoCodeId);
      return (await this.redemptions.findById(id)) as PromoRedemption;
    });
  }

  public listPayouts(filter: PayoutFilter): Promise<Page<PromoterPayout>> {
    return this.payouts.list(filter);
  }

  public async createPayout(
    command: CreatePayoutCommand,
    actor: string,
  ): Promise<PromoterPayout> {
    const uniqueIds = command.redemptionIds?.length
      ? [...new Set(command.redemptionIds)]
      : undefined;

    const { payout, promoter } = await this.unitOfWork.run(async () => {
      const promoter = await this.promoters.findById(command.promoterId);
      if (!promoter) {
        throw new EntityNotFoundError('Promoter', command.promoterId);
      }
      const locked = await this.redemptions.lockApprovedForPayout(
        command.promoterId,
        uniqueIds,
      );
      if (uniqueIds && locked.length !== uniqueIds.length) {
        throw new BusinessRuleError(
          'Some selected commissions are not eligible for payout',
          'invalid_payout_redemptions',
        );
      }
      const amountCents = locked.reduce(
        (acc, item) => acc + toCents(item.commissionAmount),
        0,
      );
      if (!locked.length || amountCents <= 0) {
        throw new BusinessRuleError(
          'No approved commissions available to pay',
          'no_approved_commissions',
        );
      }
      const paidAt = new Date();
      const created = await this.payouts.create(
        {
          promoterId: command.promoterId,
          amount: fromCents(amountCents),
          method: command.method,
          reference: command.reference?.trim() ?? '',
          notes: command.notes?.trim() ?? '',
          paidAt,
        },
        actor,
      );
      await this.redemptions.markPaid(
        locked.map((item) => item.id),
        created.id,
        paidAt,
        actor,
      );
      return {
        payout: { ...created, redemptionsCount: locked.length },
        promoter,
      };
    });

    void this.notifications?.tryNotifyPayout({
      promoterEmail: promoter.email,
      promoterName: promoter.name,
      amount: payout.amount,
      method: payout.method,
      reference: payout.reference,
      redemptionsCount: payout.redemptionsCount,
      notes: payout.notes,
    });
    return payout;
  }

  public async getStatusForUser(userId: string): Promise<{ isPromoter: boolean }> {
    return { isPromoter: await this.promoters.existsByUserId(userId) };
  }

  public async getMyDashboard(userId: string): Promise<PromoterDashboard> {
    const promoter = await this.promoters.findByUserId(userId);
    if (!promoter) {
      throw new EntityNotFoundError('Promoter');
    }
    const summary = await this.promoters.findSummaryById(promoter.id);
    const codes = await this.codes.listByPromoter(promoter.id);
    const redemptions = await this.redemptions.listByPromoter(promoter.id);
    const payouts = await this.payouts.listByPromoter(promoter.id);

    return {
      promoter: {
        id: promoter.id,
        name: promoter.name,
        email: promoter.email,
        defaultCommissionRate: promoter.defaultCommissionRate,
        payoutMethod: promoter.payoutMethod,
        payoutDetails: promoter.payoutDetails,
        active: promoter.active,
      },
      stats: summary?.stats ?? {
        pendingAmount: 0,
        approvedAmount: 0,
        paidAmount: 0,
        totalEarned: 0,
        totalRedemptions: 0,
        codesCount: codes.length,
      },
      codes: codes.map((code) => ({
        id: code.id,
        code: code.code,
        description: code.description,
        discountType: code.discountType,
        discountValue: code.discountValue,
        maxDiscount: code.maxDiscount,
        minOrderAmount: code.minOrderAmount,
        effectiveCommissionRate: code.effectiveCommissionRate,
        usesCount: code.usesCount,
        maxUses: code.maxUses,
        startsAt: code.startsAt,
        expiresAt: code.expiresAt,
        active: code.active,
      })),
      redemptions: redemptions.map((item) => this.toReferralRedemption(item)),
      payouts,
    };
  }

  public async listMyRedemptions(
    userId: string,
    filter: PageRequest & { status?: RedemptionStatus },
  ): Promise<Page<PromoterReferralRedemption>> {
    const promoter = await this.promoters.findByUserId(userId);
    if (!promoter) {
      throw new EntityNotFoundError('Promoter');
    }
    const page = await this.redemptions.list({
      ...filter,
      promoterId: promoter.id,
    });
    return {
      ...page,
      items: page.items.map((item) => this.toReferralRedemption(item)),
    };
  }

  public async listMyPayouts(
    userId: string,
    request: PageRequest,
  ): Promise<Page<PromoterPayout>> {
    const promoter = await this.promoters.findByUserId(userId);
    if (!promoter) {
      throw new EntityNotFoundError('Promoter');
    }
    return this.payouts.list({ ...request, promoterId: promoter.id });
  }

  private toReferralRedemption(item: PromoRedemption): PromoterReferralRedemption {
    return {
      id: item.id,
      orderNumber: item.orderNumber,
      orderStatus: item.orderStatus,
      code: item.codeSnapshot,
      commissionableAmount: item.commissionableAmount,
      commissionRate: item.commissionRate,
      commissionAmount: item.commissionAmount,
      status: item.status,
      statusReason: item.statusReason,
      createdAt: item.createdAt,
      approvedAt: item.approvedAt,
      paidAt: item.paidAt,
      payoutReference: item.payoutReference,
    };
  }

  private async resolveUserId(
    userLogin: string | null | undefined,
    excludePromoterId: string | null,
  ): Promise<string | null> {
    const trimmed = userLogin?.trim();
    if (!trimmed) {
      return null;
    }
    const user = await this.users.findByLogin(trimmed);
    if (!user) {
      throw new BusinessRuleError(
        `No user account found for ${trimmed}`,
        'unknown_user',
      );
    }
    const existing = await this.promoters.findByUserId(user.id);
    if (existing && existing.id !== excludePromoterId) {
      throw new ConflictError(
        'This user account is already linked to another promoter',
        'promoter_user_already_linked',
      );
    }
    return user.id;
  }

  private async validatePromoCodeCommand(command: SavePromoCodeCommand) {
    const code = normalizePromoCode(command.code);
    if (!PROMO_CODE_PATTERN.test(code)) {
      throw new BusinessRuleError(
        'Promo code must be 3 to 32 ASCII letters, digits, hyphens or underscores',
        'invalid_promo_code_format',
      );
    }
    if (
      command.discountType === PromoDiscountType.Percentage &&
      command.discountValue > 100
    ) {
      throw new BusinessRuleError(
        'Percentage discount cannot exceed 100%',
        'invalid_discount_value',
      );
    }
    if (
      command.startsAt &&
      command.expiresAt &&
      command.startsAt >= command.expiresAt
    ) {
      throw new BusinessRuleError(
        'Expiration date must be after start date',
        'invalid_date_range',
      );
    }
    if (command.promoterId) {
      const promoter = await this.promoters.findById(command.promoterId);
      if (!promoter) {
        throw new BusinessRuleError(
          `Unknown promoter ${command.promoterId}`,
          'unknown_promoter',
        );
      }
    }
    return {
      code,
      description: command.description?.trim() ?? '',
      promoterId: command.promoterId ?? null,
      discountType: command.discountType,
      discountValue: command.discountValue,
      maxDiscount:
        command.discountType === PromoDiscountType.Percentage
          ? (command.maxDiscount ?? null)
          : null,
      minOrderAmount: command.minOrderAmount ?? null,
      commissionRate: command.promoterId ? (command.commissionRate ?? null) : null,
      maxUses: command.maxUses ?? null,
      maxUsesPerCustomer: command.maxUsesPerCustomer ?? null,
      startsAt: command.startsAt ?? null,
      expiresAt: command.expiresAt ?? null,
      active: command.active,
    };
  }
}
