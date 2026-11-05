import { roundMoney } from '../../../common/domain/money.js';

interface Priced {
  price: number;
  tax: number;
  discount: number;
}

/**
 * Price with tax included, before discount.
 */
export const grossPrice = (variant: Pick<Priced, 'price' | 'tax'>): number =>
  roundMoney(variant.price * (1 + variant.tax / 100));

/**
 * Price shown to the customer: tax included and discount applied.
 */
export const finalPrice = (variant: Priced): number =>
  roundMoney(grossPrice(variant) * (1 - variant.discount / 100));
