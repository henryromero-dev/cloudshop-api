import { describe, expect, it } from 'vitest';
import {
  PROMO_CODE_PATTERN,
  PromoDiscountType,
  calculateCommission,
  calculatePromoDiscount,
  normalizePromoCode,
} from './promo-math.js';

describe('promo-math', () => {
  it('normalizes promo codes to trimmed uppercase ASCII', () => {
    expect(normalizePromoCode('  maria-10  ')).toBe('MARIA-10');
    expect(PROMO_CODE_PATTERN.test('MARIA_10')).toBe(true);
    expect(PROMO_CODE_PATTERN.test('AB')).toBe(false);
    expect(PROMO_CODE_PATTERN.test('MARÍA10')).toBe(false);
  });

  it('computes percentage discounts in integer cents with optional cap', () => {
    expect(
      calculatePromoDiscount(99.99, {
        discountType: PromoDiscountType.Percentage,
        discountValue: 15,
        maxDiscount: null,
      }),
    ).toBe(15);

    expect(
      calculatePromoDiscount(200, {
        discountType: PromoDiscountType.Percentage,
        discountValue: 20,
        maxDiscount: 25,
      }),
    ).toBe(25);
  });

  it('clamps fixed discounts so they never exceed item total', () => {
    expect(
      calculatePromoDiscount(18.5, {
        discountType: PromoDiscountType.Fixed,
        discountValue: 25,
        maxDiscount: null,
      }),
    ).toBe(18.5);
  });

  it('computes commissions in integer cents', () => {
    expect(calculateCommission(84.99, 10)).toBe(8.5);
    expect(calculateCommission(100, 12.5)).toBe(12.5);
    expect(calculateCommission(100, 0)).toBe(0);
    expect(calculateCommission(0, 15)).toBe(0);
  });
});
