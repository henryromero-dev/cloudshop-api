import { fromCents, toCents } from '../../../common/domain/money.js';
import { CustomerDetails } from '../../../common/domain/customer-details.js';

export interface CheckoutPolicy {
  currency: string;
  freeShippingThreshold: number;
  flatShippingCost: number;
  /** Public PayPal client id; `null` when PayPal is not configured on the server. */
  paypalClientId: string | null;
}

export interface PagoMovilConfig {
  bankCode: string;
  bankName: string;
  phone: string;
  document: string;
  rate: number;
  rateUpdatedAt: string;
}

export type CheckoutConfig = CheckoutPolicy & {
  binanceEnabled: boolean;
  pagoMovil: PagoMovilConfig | null;
};

export const CHECKOUT_POLICY = Symbol('CHECKOUT_POLICY');

export const MAX_LINE_QUANTITY = 50;

/** The store sells in a single currency. */
export const STORE_CURRENCY = 'USD';

export interface CartItem {
  variantId: string;
  quantity: number;
}

export interface QuoteLine {
  variantId: string;
  productId: string;
  name: string;
  sku: string;
  image: string;
  unitPrice: number;
  quantity: number;
}

export interface Quote {
  lines: QuoteLine[];
  itemTotal: number;
  shippingCost: number;
  total: number;
  currency: string;
}

export interface CheckoutIntentItem {
  variantId: string;
  quantity: number;
  unitPrice: number;
  productId?: string;
  name?: string;
  sku?: string;
  image?: string;
}

export type CheckoutIntentStatus =
  'created' | 'capturing' | 'completed' | 'failed';

export interface CheckoutIntent {
  id: string;
  provider: string;
  providerOrderId: string;
  status: CheckoutIntentStatus;
  items: CheckoutIntentItem[];
  shipping: CustomerDetails;
  shippingCost: number;
  amount: number;
  currency: string;
  userId: string | null;
  orderId: string | null;
}

export type NewCheckoutIntent = Omit<
  CheckoutIntent,
  'id' | 'status' | 'orderId'
>;

/**
 * Shipping is free from the threshold and flat-rate below it. Works on the tax-included item total.
 */
export function calculateShipping(
  itemTotal: number,
  policy: CheckoutPolicy,
): number {
  if (itemTotal <= 0) {
    return 0;
  }
  return itemTotal >= policy.freeShippingThreshold
    ? 0
    : policy.flatShippingCost;
}

/**
 * Sums a quote in integer cents so `itemTotal + shippingCost === total` holds exactly (PayPal validates it strictly).
 */
export function buildQuote(lines: QuoteLine[], policy: CheckoutPolicy): Quote {
  const itemCents = lines.reduce(
    (acc, line) => acc + toCents(line.unitPrice) * line.quantity,
    0,
  );
  const shippingCents = toCents(
    calculateShipping(fromCents(itemCents), policy),
  );
  return {
    lines,
    itemTotal: fromCents(itemCents),
    shippingCost: fromCents(shippingCents),
    total: fromCents(itemCents + shippingCents),
    currency: policy.currency,
  };
}
