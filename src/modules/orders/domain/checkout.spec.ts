import { describe, expect, it } from 'vitest';
import {
  ParcelItem,
  QuoteLine,
  buildQuote,
  calculateShipping,
} from './checkout.js';
import { ShippingPolicy } from '../../settings/domain/settings.js';

const flat: ShippingPolicy = {
  rates: [],
  overCost: 5.99,
  freeFromEnabled: true,
  freeFrom: 75,
};

const byWeight: ShippingPolicy = {
  rates: [
    { upToKg: 0.3, cost: 2 },
    { upToKg: 1, cost: 4 },
    { upToKg: 2, cost: 8 },
  ],
  overCost: 40,
  freeFromEnabled: false,
  freeFrom: 75,
};

const line = (unitPrice: number, quantity: number): QuoteLine => ({
  variantId: `v-${unitPrice}`,
  productId: 'p',
  name: 'Tee',
  sku: 'T',
  image: '',
  unitPrice,
  quantity,
});

const item = (weight: number, quantity = 1, freeShipping = false): ParcelItem => ({
  weight,
  quantity,
  freeShipping,
});

describe('calculateShipping', () => {
  it('charges the first rate the weight of the whole parcel fits in', () => {
    expect(calculateShipping(10, [item(1)], byWeight)).toBe(4);
    expect(calculateShipping(10, [item(1.001)], byWeight)).toBe(8);
    expect(calculateShipping(10, [item(0.5, 3)], byWeight)).toBe(8);
  });

  it('adds up weights without decimal drift', () => {
    expect(calculateShipping(10, [item(0.1), item(0.2)], byWeight)).toBe(2);
  });

  it('charges the open rate above the heaviest one, and for any weight without rates', () => {
    expect(calculateShipping(10, [item(12)], byWeight)).toBe(40);
    expect(calculateShipping(10, [item(12)], flat)).toBe(5.99);
  });

  it('leaves out the weight of what ships free, and charges nothing when everything does', () => {
    expect(calculateShipping(10, [item(1), item(5, 1, true)], byWeight)).toBe(4);
    expect(calculateShipping(10, [item(5, 2, true)], byWeight)).toBe(0);
    expect(calculateShipping(0, [], byWeight)).toBe(0);
  });

  it('is free from the threshold only while that is switched on', () => {
    expect(calculateShipping(74.99, [item(1)], flat)).toBe(5.99);
    expect(calculateShipping(75, [item(1)], flat)).toBe(0);
    expect(calculateShipping(300, [item(1)], byWeight)).toBe(4);
  });
});

describe('buildQuote', () => {
  it('adds up exactly in cents even with awkward decimals', () => {
    const quote = buildQuote([line(19.99, 3), line(0.1, 3)], [item(1)], flat, 'USD');

    expect(quote.itemTotal).toBe(60.27);
    expect(quote.shippingCost).toBe(5.99);
    expect(quote.total).toBe(66.26);
    expect(Math.round((quote.itemTotal + quote.shippingCost) * 100)).toBe(
      Math.round(quote.total * 100),
    );
  });

  it('has no shipping when the items reach the threshold', () => {
    const quote = buildQuote([line(80, 1)], [item(1)], flat, 'USD');
    expect(quote).toMatchObject({
      itemTotal: 80,
      promoDiscount: 0,
      promo: null,
      shippingCost: 0,
      total: 80,
      currency: 'USD',
    });
  });

  it('subtracts promo discount before evaluating free shipping and keeps exact cents', () => {
    const quote = buildQuote([line(80, 1)], [item(1)], flat, 'USD', {
      code: 'SAVE10',
      discountType: 'percentage',
      discountValue: 10,
      discountAmount: 8,
    });
    expect(quote).toMatchObject({
      itemTotal: 80,
      promoDiscount: 8,
      shippingCost: 5.99,
      total: 77.99,
    });
  });
});
