import { roundMoney } from '../../../common/domain/money.js';
import { NewOrderItem, OrderTotals } from './order.js';

type PricedItem = Pick<NewOrderItem, 'price' | 'quantity' | 'discount' | 'tax'>;

export const calculateItemTotal = (item: PricedItem): number => {
  const discounted = item.price * (1 - item.discount / 100);
  return roundMoney(discounted * (1 + item.tax / 100) * item.quantity);
};

/**
 * Totals of an order. `total` = subtotal - discount - promoDiscount + tax + shipping, matching what the customer is charged.
 */
export function calculateOrderTotals(
  items: PricedItem[],
  shippingCost = 0,
  promoDiscount = 0,
): OrderTotals {
  const subtotal = items.reduce(
    (acc, item) => acc + item.price * item.quantity,
    0,
  );
  const discount = items.reduce(
    (acc, item) => acc + item.price * item.quantity * (item.discount / 100),
    0,
  );
  const tax = items.reduce(
    (acc, item) =>
      acc +
      item.price * item.quantity * (1 - item.discount / 100) * (item.tax / 100),
    0,
  );
  return {
    subtotal: roundMoney(subtotal),
    discount: roundMoney(discount),
    tax: roundMoney(tax),
    total: roundMoney(
      Math.max(0, subtotal - discount + tax - promoDiscount + shippingCost),
    ),
  };
}
