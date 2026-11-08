import { describe, expect, it } from 'vitest';
import {
  CheckoutPolicy,
  QuoteLine,
  buildQuote,
  calculateShipping,
} from './checkout.js';

const policy: CheckoutPolicy = {
  currency: 'USD',
  freeShippingThreshold: 75,
  flatShippingCost: 5.99,
  paypalClientId: null,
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

describe('calculateShipping', () => {
  it('charges the flat rate below the threshold', () => {
    expect(calculateShipping(74.99, policy)).toBe(5.99);
  });

  it('is free from the threshold on and for an empty cart', () => {
    expect(calculateShipping(75, policy)).toBe(0);
    expect(calculateShipping(300, policy)).toBe(0);
    expect(calculateShipping(0, policy)).toBe(0);
  });
});

describe('buildQuote', () => {
  it('adds up exactly in cents even with awkward decimals', () => {
    const quote = buildQuote([line(19.99, 3), line(0.1, 3)], policy);

    expect(quote.itemTotal).toBe(60.27);
    expect(quote.shippingCost).toBe(5.99);
    expect(quote.total).toBe(66.26);
    expect(Math.round((quote.itemTotal + quote.shippingCost) * 100)).toBe(
      Math.round(quote.total * 100),
    );
  });

  it('has no shipping when the items reach the threshold', () => {
    const quote = buildQuote([line(80, 1)], policy);
    expect(quote).toMatchObject({
      itemTotal: 80,
      shippingCost: 0,
      total: 80,
      currency: 'USD',
    });
  });
});
