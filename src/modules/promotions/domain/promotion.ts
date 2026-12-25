import { Audit } from '../../../common/domain/audit.js';
import { Page, PageRequest } from '../../../common/domain/page.js';
import { PromoDiscountRule, PromoDiscountType } from './promo-math.js';

export { PromoDiscountType };
export type { PromoDiscountRule };

export const RedemptionStatus = {
  None: 'none',
  Pending: 'pending',
  Approved: 'approved',
  Paid: 'paid',
  Cancelled: 'cancelled',
} as const;
export type RedemptionStatus =
  (typeof RedemptionStatus)[keyof typeof RedemptionStatus];

export const PayoutMethod = {
  PagoMovil: 'pago_movil',
  Binance: 'binance',
  PayPal: 'paypal',
  Other: 'other',
} as const;
export type PayoutMethod = (typeof PayoutMethod)[keyof typeof PayoutMethod];

export interface Promoter extends Audit {
  id: string;
  name: string;
  email: string;
  userId: string | null;
  linkedUsername: string | null;
  defaultCommissionRate: number;
  payoutMethod: PayoutMethod | null;
  payoutDetails: string;
  notes: string;
  active: boolean;
}

export interface PromoterStats {
  pendingAmount: number;
  approvedAmount: number;
  paidAmount: number;
  totalEarned: number;
  totalRedemptions: number;
  codesCount: number;
}

export interface PromoterSummary extends Promoter {
  stats: PromoterStats;
}

export interface PromoterWriteData {
  name: string;
  email: string;
  userId: string | null;
  defaultCommissionRate: number;
  payoutMethod: PayoutMethod | null;
  payoutDetails: string;
  notes: string;
  active: boolean;
}

export interface PromoCode extends Audit {
  id: string;
  code: string;
  description: string;
  promoterId: string | null;
  promoterName: string | null;
  discountType: PromoDiscountType;
  discountValue: number;
  maxDiscount: number | null;
  minOrderAmount: number | null;
  commissionRate: number | null;
  effectiveCommissionRate: number;
  maxUses: number | null;
  maxUsesPerCustomer: number | null;
  usesCount: number;
  startsAt: Date | null;
  expiresAt: Date | null;
  active: boolean;
}

export interface PromoCodeWriteData {
  code: string;
  description: string;
  promoterId: string | null;
  discountType: PromoDiscountType;
  discountValue: number;
  maxDiscount: number | null;
  minOrderAmount: number | null;
  commissionRate: number | null;
  maxUses: number | null;
  maxUsesPerCustomer: number | null;
  startsAt: Date | null;
  expiresAt: Date | null;
  active: boolean;
}

export interface AppliedPromoSnapshot extends PromoDiscountRule {
  promoCodeId: string;
  code: string;
  description?: string;
  discountAmount: number;
  promoterId: string | null;
  commissionRate: number;
}

export interface PromoRedemption extends Audit {
  id: string;
  promoCodeId: string;
  promoterId: string | null;
  promoterName: string | null;
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  orderTotal: number;
  userId: string | null;
  customerEmail: string;
  codeSnapshot: string;
  discountType: PromoDiscountType;
  discountValue: number;
  maxDiscount: number | null;
  discountAmount: number;
  commissionableAmount: number;
  commissionRate: number;
  commissionAmount: number;
  status: RedemptionStatus;
  statusReason: string;
  approvedAt: Date | null;
  paidAt: Date | null;
  cancelledAt: Date | null;
  payoutId: string | null;
  payoutReference: string | null;
}

export interface NewPromoRedemption {
  promoCodeId: string;
  promoterId: string | null;
  orderId: string;
  userId: string | null;
  customerEmail: string;
  codeSnapshot: string;
  discountType: PromoDiscountType;
  discountValue: number;
  maxDiscount: number | null;
  discountAmount: number;
  commissionableAmount: number;
  commissionRate: number;
  commissionAmount: number;
  status: RedemptionStatus;
}

export interface PromoterPayout extends Audit {
  id: string;
  promoterId: string;
  promoterName: string;
  amount: number;
  method: PayoutMethod;
  reference: string;
  notes: string;
  paidAt: Date;
  redemptionsCount: number;
}

export interface PromoterReferralRedemption {
  id: string;
  orderNumber: string;
  orderStatus: string;
  code: string;
  commissionableAmount: number;
  commissionRate: number;
  commissionAmount: number;
  status: RedemptionStatus;
  statusReason: string;
  createdAt: Date;
  approvedAt: Date | null;
  paidAt: Date | null;
  payoutReference: string | null;
}

export interface PromoterReferralCode {
  id: string;
  code: string;
  description: string;
  discountType: PromoDiscountType;
  discountValue: number;
  maxDiscount: number | null;
  minOrderAmount: number | null;
  effectiveCommissionRate: number;
  usesCount: number;
  maxUses: number | null;
  startsAt: Date | null;
  expiresAt: Date | null;
  active: boolean;
}

export interface PromoterDashboard {
  promoter: {
    id: string;
    name: string;
    email: string;
    defaultCommissionRate: number;
    payoutMethod: PayoutMethod | null;
    payoutDetails: string;
    active: boolean;
  };
  stats: PromoterStats;
  codes: PromoterReferralCode[];
  redemptions: PromoterReferralRedemption[];
  payouts: PromoterPayout[];
}

export interface RedemptionFilter extends PageRequest {
  promoterId?: string;
  promoCodeId?: string;
  status?: RedemptionStatus;
}

export interface PayoutFilter extends PageRequest {
  promoterId?: string;
}

export abstract class PromoterRepository {
  public abstract list(request: PageRequest): Promise<Page<PromoterSummary>>;
  public abstract listAll(): Promise<Promoter[]>;
  public abstract findById(id: string): Promise<Promoter | null>;
  public abstract findSummaryById(id: string): Promise<PromoterSummary | null>;
  public abstract findByUserId(userId: string): Promise<Promoter | null>;
  public abstract existsByUserId(userId: string): Promise<boolean>;
  public abstract create(data: PromoterWriteData, actor: string): Promise<Promoter>;
  public abstract update(
    id: string,
    data: PromoterWriteData,
    actor: string,
  ): Promise<Promoter | null>;
  public abstract delete(id: string, actor: string): Promise<boolean>;
}

export abstract class PromoCodeRepository {
  public abstract list(
    request: PageRequest & { promoterId?: string },
  ): Promise<Page<PromoCode>>;
  public abstract listByPromoter(promoterId: string): Promise<PromoCode[]>;
  public abstract findById(id: string): Promise<PromoCode | null>;
  public abstract findByCode(code: string): Promise<PromoCode | null>;
  public abstract create(
    data: PromoCodeWriteData,
    actor: string,
  ): Promise<PromoCode>;
  public abstract update(
    id: string,
    data: PromoCodeWriteData,
    actor: string,
  ): Promise<PromoCode | null>;
  public abstract delete(id: string, actor: string): Promise<boolean>;
  /** Atomically increments `uses_count` only when below `max_uses` (or unlimited). Holds row lock until commit. */
  public abstract incrementUsesIfAvailable(id: string): Promise<boolean>;
  /** Unconditional increment used when an already-captured external payment finishes order placement. */
  public abstract incrementUses(id: string): Promise<void>;
  public abstract decrementUses(id: string): Promise<void>;
}

export abstract class PromoRedemptionRepository {
  public abstract list(filter: RedemptionFilter): Promise<Page<PromoRedemption>>;
  public abstract listByPromoter(promoterId: string): Promise<PromoRedemption[]>;
  public abstract findById(id: string): Promise<PromoRedemption | null>;
  public abstract findByOrderId(orderId: string): Promise<PromoRedemption | null>;
  public abstract countActiveForCustomer(
    promoCodeId: string,
    customer: { userId?: string | null; email?: string | null },
  ): Promise<number>;
  public abstract create(
    data: NewPromoRedemption,
    actor: string,
  ): Promise<PromoRedemption>;
  public abstract updateAmounts(
    id: string,
    amounts: {
      discountAmount: number;
      commissionableAmount: number;
      commissionAmount: number;
    },
    actor: string,
  ): Promise<void>;
  public abstract approveByOrderId(orderId: string, actor: string): Promise<boolean>;
  public abstract approveById(id: string, actor: string): Promise<boolean>;
  /** Moves a `pending` or `none` redemption to `cancelled` and returns its `promoCodeId` when it changed. */
  public abstract cancelByOrderId(
    orderId: string,
    reason: string,
    actor: string,
  ): Promise<string | null>;
  /** Moves a `pending` or `approved` redemption to `cancelled` and returns its `promoCodeId` when it changed. */
  public abstract cancelById(
    id: string,
    reason: string,
    actor: string,
  ): Promise<string | null>;
  /** Locks approved unpaid redemptions for a promoter inside a transaction so concurrent payouts cannot double-pay. */
  public abstract lockApprovedForPayout(
    promoterId: string,
    redemptionIds?: string[],
  ): Promise<{ id: string; commissionAmount: number }[]>;
  public abstract markPaid(
    ids: string[],
    payoutId: string,
    paidAt: Date,
    actor: string,
  ): Promise<void>;
}

export abstract class PromoterPayoutRepository {
  public abstract list(filter: PayoutFilter): Promise<Page<PromoterPayout>>;
  public abstract listByPromoter(promoterId: string): Promise<PromoterPayout[]>;
  public abstract create(
    data: {
      promoterId: string;
      amount: number;
      method: PayoutMethod;
      reference: string;
      notes: string;
      paidAt: Date;
    },
    actor: string,
  ): Promise<PromoterPayout>;
}
