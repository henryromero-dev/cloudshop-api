import { fromCents, toCents } from '../../../common/domain/money.js';

export const PromoDiscountType = {
  Percentage: 'percentage',
  Fixed: 'fixed',
} as const;
export type PromoDiscountType =
  (typeof PromoDiscountType)[keyof typeof PromoDiscountType];

export const PROMO_CODE_PATTERN = /^[A-Z0-9_-]{3,32}$/;

export interface PromoDiscountRule {
  discountType: PromoDiscountType;
  discountValue: number;
  maxDiscount: number | null;
}

export function normalizePromoCode(raw: string): string {
  return raw.trim().toUpperCase();
}

/**
 * Computes the order-level discount in integer cents so `itemTotal - discount + shipping === total`
 * holds strictly (required by PayPal breakdown validation) and never exceeds `itemTotal`.
 */
export function calculatePromoDiscount(
  itemTotal: number,
  rule: PromoDiscountRule,
): number {
  const itemCents = Math.max(0, toCents(itemTotal));
  if (itemCents === 0) {
    return 0;
  }

  let rawCents: number;
  if (rule.discountType === PromoDiscountType.Percentage) {
    const bps = Math.round(rule.discountValue * 100);
    rawCents = Math.round((itemCents * bps) / 10_000);
    if (rule.maxDiscount !== null) {
      rawCents = Math.min(rawCents, Math.max(0, toCents(rule.maxDiscount)));
    }
  } else {
    rawCents = Math.max(0, toCents(rule.discountValue));
  }

  return fromCents(Math.max(0, Math.min(rawCents, itemCents)));
}

/**
 * Computes a promoter's commission in integer cents from the post-discount merchandise subtotal
 * (shipping is never commissionable).
 */
export function calculateCommission(
  commissionableAmount: number,
  commissionRate: number,
): number {
  const baseCents = Math.max(0, toCents(commissionableAmount));
  if (baseCents === 0 || commissionRate <= 0) {
    return 0;
  }
  const bps = Math.round(commissionRate * 100);
  return fromCents(Math.round((baseCents * bps) / 10_000));
}
