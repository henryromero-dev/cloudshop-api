import { describe, expect, it } from 'vitest';
import { shortName, summarize, variantsBought } from './review.js';

describe('summarize', () => {
  it('has nothing to average when nobody has voted', () => {
    expect(summarize([0, 0, 0, 0, 0])).toEqual({ average: 0, count: 0, distribution: [0, 0, 0, 0, 0] });
  });

  it('averages the stars, to two decimals', () => {
    expect(summarize([1, 0, 0, 1, 1]).average).toBe(3.33);
    expect(summarize([0, 0, 0, 0, 4])).toEqual({ average: 5, count: 4, distribution: [0, 0, 0, 0, 4] });
  });
});

describe('shortName', () => {
  it.each([
    ['Ana', 'López', 'Ana L.'],
    ['  Ana ', ' lópez', 'Ana L.'],
    ['Ana', '', 'Ana'],
    ['', 'López', 'L.'],
    ['', '', ''],
  ])('turns %j %j into %j', (first, last, expected) => {
    expect(shortName(first, last)).toBe(expected);
  });
});

describe('shortName with long names', () => {
  it('never goes over the size of the column, even with the initial added', () => {
    const name = shortName('A'.repeat(80), 'López');

    expect(name.length).toBeLessThanOrEqual(80);
    expect(name.endsWith(' L.')).toBe(true);
  });
});

describe('variantsBought', () => {
  const catalog = [
    { id: 'v-1', color: { name: 'Negro', hex: '#000' }, size: { code: 'S' } },
    { id: 'v-2', color: { name: 'Negro', hex: '#000' }, size: null },
    { id: 'v-3', color: null, size: null },
  ];
  const line = (variantId: string | null, productId: string | null = 'p-1') => ({ variantId, productId });

  it('takes the color and size of each variant of the product that was bought', () => {
    expect(variantsBought([line('v-1'), line('v-2')], 'p-1', catalog)).toEqual([
      { color: 'Negro', colorHex: '#000', size: 'S' },
      { color: 'Negro', colorHex: '#000', size: null },
    ]);
  });

  it('leaves out repeats, other products, lines without a variant, and variants with neither color nor size', () => {
    expect(variantsBought([line('v-1'), line('v-1'), line('v-2', 'p-2'), line(null), line('v-3'), line('gone')], 'p-1', catalog)).toEqual([
      { color: 'Negro', colorHex: '#000', size: 'S' },
    ]);
  });
});
