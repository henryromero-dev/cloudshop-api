import { describe, expect, it } from 'vitest';
import { finalPrice, grossPrice } from './pricing.js';

describe('catalog pricing', () => {
  it('adds tax to get the gross price', () => {
    expect(grossPrice({ price: 100, tax: 10 })).toBe(110);
  });

  it('applies the discount after tax for the final price', () => {
    expect(finalPrice({ price: 100, tax: 10, discount: 50 })).toBe(55);
  });

  it('rounds to cents', () => {
    expect(finalPrice({ price: 19.99, tax: 8.25, discount: 12.5 })).toBe(18.94);
  });
});
