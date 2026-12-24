import { fromCents, toCents } from '../../../common/domain/money.js';
import { CustomerDetails } from '../../../common/domain/customer-details.js';
import { ShippingPolicy } from '../../settings/domain/settings.js';

export interface CheckoutPolicy {
  currency: string;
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
  /** `null` when the store does not give free shipping by purchase amount. */
  freeShippingThreshold: number | null;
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

/** What a cart line adds to the parcel. `weight` is the weight of one unit, in kilograms. */
export interface ParcelItem {
  weight: number;
  freeShipping: boolean;
  quantity: number;
}

/**
 * Charged by the weight of the units that do not ship free, unless the tax-included item total earns free shipping.
 */
export function calculateShipping(
  itemTotal: number,
  parcel: ParcelItem[],
  shipping: ShippingPolicy,
): number {
  const charged = parcel.filter((item) => !item.freeShipping);
  if (
    !charged.length ||
    (shipping.freeFromEnabled && itemTotal >= shipping.freeFrom)
  ) {
    return 0;
  }
  // Added up in grams: 0.1 kg + 0.2 kg must still fit a 0.3 kg rate.
  const grams = charged.reduce(
    (acc, item) => acc + Math.round(item.weight * 1000) * item.quantity,
    0,
  );
  const rate = shipping.rates.find(
    (candidate) => grams <= Math.round(candidate.upToKg * 1000),
  );
  return rate ? rate.cost : shipping.overCost;
}

/**
 * Sums a quote in integer cents so `itemTotal + shippingCost === total` holds exactly (PayPal validates it strictly).
 */
export function buildQuote(
  lines: QuoteLine[],
  parcel: ParcelItem[],
  shipping: ShippingPolicy,
  currency: string,
): Quote {
  const itemCents = lines.reduce(
    (acc, line) => acc + toCents(line.unitPrice) * line.quantity,
    0,
  );
  const shippingCents = toCents(
    calculateShipping(fromCents(itemCents), parcel, shipping),
  );
  return {
    lines,
    itemTotal: fromCents(itemCents),
    shippingCost: fromCents(shippingCents),
    total: fromCents(itemCents + shippingCents),
    currency,
  };
}
