import { describe, expect, it } from 'vitest';
import { calculateItemTotal, calculateOrderTotals } from './order-pricing.js';

const item = (
  overrides: Partial<{
    price: number;
    quantity: number;
    discount: number;
    tax: number;
  }> = {},
) => ({
  price: 100,
  quantity: 2,
  discount: 10,
  tax: 10,
  ...overrides,
});

describe('order pricing', () => {
  it('applies the discount before the tax and multiplies by quantity', () => {
    expect(calculateItemTotal(item())).toBe(198);
  });

  it('computes order totals and includes shipping in the total only', () => {
    const totals = calculateOrderTotals(
      [item(), item({ quantity: 1, discount: 0 })],
      5.99,
    );

    expect(totals).toEqual({
      subtotal: 300,
      discount: 20,
      tax: 28,
      total: 313.99,
    });
  });

  it('is zero for an empty order', () => {
    expect(calculateOrderTotals([])).toEqual({
      subtotal: 0,
      discount: 0,
      tax: 0,
      total: 0,
    });
  });
});
