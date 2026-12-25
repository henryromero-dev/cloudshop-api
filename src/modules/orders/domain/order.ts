import { Audit } from '../../../common/domain/audit.js';
import { CustomerDetails } from '../../../common/domain/customer-details.js';
import { Page, PageRequest } from '../../../common/domain/page.js';

export const OrderStatus = {
  Pending: 'pending',
  Paid: 'paid',
  Shipped: 'shipped',
  Delivered: 'delivered',
  Cancelled: 'cancelled',
} as const;
export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

const PROGRESS: Record<string, number> = {
  pending: 0,
  paid: 1,
  shipped: 2,
  delivered: 3,
};

/**
 * Orders only move forward (pending, paid, shipped, delivered) and can be cancelled until they are delivered.
 * Delivered and cancelled orders are final.
 */
export function canMoveTo(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return true;
  if (from === OrderStatus.Cancelled || from === OrderStatus.Delivered)
    return false;
  if (to === OrderStatus.Cancelled) return true;
  return PROGRESS[to] > PROGRESS[from];
}

export const PaymentMethod = {
  PayPal: 'paypal',
  Binance: 'binance',
  PagoMovil: 'pago_movil',
  Contact: 'contact',
} as const;
export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

export const ContactChannel = {
  Email: 'email',
  Phone: 'phone',
  Whatsapp: 'whatsapp',
} as const;
export type ContactChannel =
  (typeof ContactChannel)[keyof typeof ContactChannel];

export type ShippingDetails = CustomerDetails;

export interface OrderItem {
  id: string;
  variantId: string | null;
  productId: string | null;
  name: string;
  sku: string;
  image: string;
  quantity: number;
  price: number;
  discount: number;
  tax: number;
  total: number;
}

export type NewOrderItem = Omit<OrderItem, 'id' | 'productId'>;

export interface OrderShipping {
  cost: number;
  details: ShippingDetails;
}

/** What a Pago Móvil order needs to be checked against the bank statement. The reference is the order's `transactionId`. */
export interface PagoMovilPayment {
  /** Bolívares the customer has to send, fixed when the order was placed. */
  amountVes: number;
  /** Bolívares per dollar used for that amount. */
  rate: number;
  /** Bank the customer paid from (four-digit code). */
  bankCode: string;
  /** Phone number the customer paid from. */
  phone: string;
}

export interface OrderPayment {
  method: PaymentMethod;
  transactionId: string | null;
  payerEmail: string | null;
  contactChannel: ContactChannel | null;
  /** Only on Pago Móvil orders. */
  pagoMovil?: PagoMovilPayment;
}

export interface OrderPromo {
  codeId: string | null;
  code: string;
  discount: number;
}

export interface OrderTotals {
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
}

export interface Order extends Audit, OrderTotals {
  id: string;
  number: string;
  customerId: string | null;
  userId: string | null;
  status: OrderStatus;
  items: OrderItem[];
  promo: OrderPromo | null;
  shipping: OrderShipping | null;
  payment: OrderPayment | null;
  /** Whether the order is currently holding units of stock (see `OrdersAdminService.update`). */
  stockReserved: boolean;
}

export interface OrderSummary {
  id: string;
  number: string;
  customerName: string;
  status: OrderStatus;
  total: number;
  createdAt: Date;
  /** Placed while signed in: only those have a chat. */
  hasAccount: boolean;
}

export interface NewOrder extends OrderTotals {
  customerId: string | null;
  userId: string | null;
  status: OrderStatus;
  items: NewOrderItem[];
  promo?: OrderPromo | null;
  shipping: OrderShipping | null;
  payment: OrderPayment | null;
  stockReserved: boolean;
}

/**
 * Fields an admin can change on an existing order. Shipping and payment are immutable snapshots.
 */
export interface OrderUpdate extends OrderTotals {
  customerId: string | null;
  status: OrderStatus;
  items: NewOrderItem[];
  promoDiscount?: number;
  stockReserved: boolean;
}

export abstract class OrderRepository {
  public abstract list(request: PageRequest): Promise<Page<OrderSummary>>;
  public abstract listByUser(userId: string): Promise<Order[]>;
  public abstract findById(id: string): Promise<Order | null>;
  public abstract create(order: NewOrder, actor: string): Promise<Order>;
  public abstract update(
    id: string,
    update: OrderUpdate,
    actor: string,
  ): Promise<Order | null>;
  public abstract listDeliveredWith(userId: string, productId: string): Promise<Order[]>;
  /** Moves a shipped order to delivered, and only if it is still shipped: `false` when it had changed meanwhile. */
  public abstract markDelivered(id: string, actor: string): Promise<boolean>;
  public abstract findInvoiceKey(id: string): Promise<string | null>;
  public abstract saveInvoiceKey(id: string, key: string): Promise<void>;
}
