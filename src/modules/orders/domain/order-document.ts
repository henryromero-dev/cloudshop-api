import { STORE_NAME } from '../../../common/domain/store.js';
import { toCents } from '../../../common/domain/money.js';
import { Order, OrderPayment } from './order.js';

export { STORE_NAME };

/**
 * Everything the PDF shows, already formatted as text. Keeping layout-free text here makes the content testable
 * without parsing a PDF, and lets the renderer be swapped without touching business formatting.
 */
export interface OrderDocumentModel {
  storeName: string;
  orderNumber: string;
  issuedAt: string;
  status: string;
  customer: { name: string; email: string; phone: string; documentId: string };
  shipTo: string[];
  payment: { method: string; details: string[] };
  items: {
    name: string;
    sku: string;
    quantity: string;
    unitPrice: string;
    discount: string;
    tax: string;
    total: string;
  }[];
  totals: { label: string; value: string; emphasis: boolean }[];
}

export interface OrderDocumentContext {
  order: Order;
  /** Used when the order has no shipping snapshot (orders created in the back office). */
  fallbackCustomer: { name: string; email: string; phone: string; documentId?: string } | null;
  currency: string;
}

export abstract class OrderDocumentRenderer {
  public abstract render(model: OrderDocumentModel): Promise<Buffer>;
}

export const formatBolivares = (amount: number): string => `Bs. ${amount.toFixed(2)}`;

const capitalize = (value: string): string =>
  value.charAt(0).toUpperCase() + value.slice(1);

function describePayment(
  payment: OrderPayment | null,
): OrderDocumentModel['payment'] {
  if (!payment) {
    return { method: 'Not specified', details: [] };
  }
  if (payment.method === 'paypal') {
    return {
      method: 'PayPal',
      details: [
        payment.transactionId ? `Transaction ${payment.transactionId}` : '',
        payment.payerEmail ? `Payer ${payment.payerEmail}` : '',
      ].filter(Boolean),
    };
  }
  if (payment.method === 'binance') {
    return {
      method: 'Binance Pay',
      details: [
        payment.transactionId ? `Transaction ${payment.transactionId}` : '',
      ].filter(Boolean),
    };
  }
  if (payment.method === 'pago_movil') {
    return {
      method: 'Pago Móvil',
      details: [
        payment.pagoMovil ? `Amount ${formatBolivares(payment.pagoMovil.amountVes)}` : '',
        payment.transactionId ? `Reference ${payment.transactionId}` : '',
        'Payment pending confirmation',
      ].filter(Boolean),
    };
  }
  return {
    method: 'Contact to pay',
    details: [
      payment.contactChannel
        ? `We will contact you via ${payment.contactChannel}`
        : '',
      'Payment pending',
    ].filter(Boolean),
  };
}

/** "City, State ZIP", leaving out what an older order does not have. */
function cityLine(details: {
  city: string;
  state: string;
  zip: string;
}): string {
  const place = [details.city, details.state].filter(Boolean).join(', ');
  return [place, details.zip].filter(Boolean).join(' ');
}

export function buildOrderDocument(
  context: OrderDocumentContext,
): OrderDocumentModel {
  const { order, currency } = context;
  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency });
  const dateTime = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  });
  const percent = (value: number): string => `${value}%`;

  const details = order.shipping?.details;
  const customer = details
    ? {
        name: `${details.firstName} ${details.lastName}`,
        email: details.email,
        phone: details.phone,
        documentId: details.documentId ?? '',
      }
    : context.fallbackCustomer
      ? {
          name: context.fallbackCustomer.name,
          email: context.fallbackCustomer.email,
          phone: context.fallbackCustomer.phone,
          documentId: context.fallbackCustomer.documentId ?? '',
        }
      : { name: '-', email: '-', phone: '-', documentId: '' };

  const totals: OrderDocumentModel['totals'] = [
    { label: 'Subtotal', value: money.format(order.subtotal), emphasis: false },
  ];
  if (toCents(order.discount) > 0) {
    totals.push({
      label: 'Discount',
      value: `-${money.format(order.discount)}`,
      emphasis: false,
    });
  }
  if (order.promo && toCents(order.promo.discount) > 0) {
    totals.push({
      label: `Promo (${order.promo.code})`,
      value: `-${money.format(order.promo.discount)}`,
      emphasis: false,
    });
  }
  if (toCents(order.tax) > 0) {
    totals.push({
      label: 'Tax',
      value: money.format(order.tax),
      emphasis: false,
    });
  }
  if (order.shipping) {
    totals.push({
      label: 'Shipping',
      value:
        order.shipping.cost === 0 ? 'Free' : money.format(order.shipping.cost),
      emphasis: false,
    });
  }
  totals.push({
    label: 'Total',
    value: money.format(order.total),
    emphasis: true,
  });

  return {
    storeName: STORE_NAME,
    orderNumber: order.number,
    issuedAt: `${dateTime.format(order.createdAt)} UTC`,
    status: capitalize(order.status),
    customer,
    shipTo: details
      ? [
          `${details.firstName} ${details.lastName}`,
          details.address,
          cityLine(details),
          details.country,
        ]
      : [],
    payment: describePayment(order.payment),
    items: order.items.map((item) => ({
      name: item.name,
      sku: item.sku,
      quantity: String(item.quantity),
      unitPrice: money.format(item.price),
      discount: percent(item.discount),
      tax: percent(item.tax),
      total: money.format(item.total),
    })),
    totals,
  };
}
