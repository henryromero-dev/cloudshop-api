import { Order, OrderPayment } from './order.js';
import { buildOrderDocument, formatBolivares } from './order-document.js';

/** Where a link to an order in the back office is built from: `<this>/backoffice/order/<id>`. */
export const STOREFRONT_BASE_URL = Symbol('STOREFRONT_BASE_URL');

export interface OrderNotification {
  subject: string;
  text: string;
  html: string;
}

/** Customer-controlled text ends up inside HTML, so every value is escaped before it is placed there. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** What the owner needs to act: how it was paid, or how to reach the customer to agree the payment. */
function describePaymentForOwner(payment: OrderPayment | null): string {
  if (!payment) return 'Not specified';
  if (payment.method === 'paypal') {
    return `PayPal${payment.transactionId ? `, transaction ${payment.transactionId}` : ''}`;
  }
  if (payment.method === 'binance') {
    return `Binance Pay${payment.transactionId ? `, transaction ${payment.transactionId}` : ''}`;
  }
  if (payment.method === 'pago_movil') {
    const details = payment.pagoMovil;
    return [
      'Pago Móvil, check it in your bank statement',
      payment.transactionId ? `reference ${payment.transactionId}` : '',
      details ? `amount ${formatBolivares(details.amountVes)} (rate ${details.rate})` : '',
      details ? `paid from phone ${details.phone}` : '',
    ]
      .filter(Boolean)
      .join(', ');
  }
  return `Contact to pay: the customer expects to be contacted${payment.contactChannel ? ` via ${payment.contactChannel}` : ''}`;
}

/** The email that tells the owner a new order came in. Pure: the same order always gives the same message. */
export function buildOrderNotification(context: {
  order: Order;
  storeName: string;
  currency: string;
  baseUrl: string;
}): OrderNotification {
  const { order, storeName, currency } = context;
  const doc = buildOrderDocument({ order, fallbackCustomer: null, currency });
  const link = `${context.baseUrl.replace(/\/$/, '')}/backoffice/order/${order.id}`;
  const total = doc.totals[doc.totals.length - 1].value;
  const payment = describePaymentForOwner(order.payment);
  const needsAction = order.payment?.method === 'contact' || order.payment?.method === 'pago_movil';

  const subject = `New order ${order.number}: ${total}${needsAction ? ' (payment pending)' : ''}`;

  const text = [
    `${storeName}: new order ${order.number}`,
    `Status: ${doc.status}`,
    `Date: ${doc.issuedAt}`,
    '',
    `Customer: ${doc.customer.name}`,
    `Email: ${doc.customer.email}`,
    `Phone: ${doc.customer.phone}`,
    `Payment: ${payment}`,
    ...(doc.shipTo.length ? ['', 'Ship to:', ...doc.shipTo.map((line) => `  ${line}`)] : []),
    '',
    'Items:',
    ...doc.items.map((item) => `  ${item.quantity} x ${item.name} (${item.sku}) - ${item.total}`),
    '',
    ...doc.totals.map((line) => `${line.label}: ${line.value}`),
    '',
    `Open the order: ${link}`,
  ].join('\n');

  const cell = 'padding:6px 8px;border-bottom:1px solid #e5e5e5;';
  const rows = doc.items
    .map(
      (item) =>
        `<tr><td style="${cell}">${escapeHtml(item.name)}<br><span style="color:#888;font-size:12px">${escapeHtml(item.sku)}</span></td><td style="${cell}text-align:center">${escapeHtml(item.quantity)}</td><td style="${cell}text-align:right">${escapeHtml(item.total)}</td></tr>`,
    )
    .join('');
  const totals = doc.totals
    .map(
      (line) =>
        `<tr><td style="padding:3px 8px;text-align:right;${line.emphasis ? 'font-weight:bold;' : ''}" colspan="2">${escapeHtml(line.label)}</td><td style="padding:3px 8px;text-align:right;${line.emphasis ? 'font-weight:bold;' : ''}">${escapeHtml(line.value)}</td></tr>`,
    )
    .join('');
  const shipTo = doc.shipTo.length
    ? `<p style="margin:12px 0 0"><strong>Ship to</strong><br>${doc.shipTo.map(escapeHtml).join('<br>')}</p>`
    : '';

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:560px;margin:0 auto">
<h2 style="margin:0 0 4px">New order ${escapeHtml(order.number)}</h2>
<p style="margin:0 0 16px;color:#666">${escapeHtml(storeName)} &middot; ${escapeHtml(doc.issuedAt)} &middot; ${escapeHtml(doc.status)}</p>
<p style="margin:0"><strong>${escapeHtml(doc.customer.name)}</strong><br>${escapeHtml(doc.customer.email)}<br>${escapeHtml(doc.customer.phone)}</p>
<p style="margin:12px 0 0"><strong>Payment</strong><br>${escapeHtml(payment)}</p>
${shipTo}
<table style="width:100%;border-collapse:collapse;margin-top:16px;font-size:14px"><thead><tr><th style="${cell}text-align:left">Item</th><th style="${cell}">Qty</th><th style="${cell}text-align:right">Total</th></tr></thead><tbody>${rows}</tbody><tfoot>${totals}</tfoot></table>
<p style="margin:20px 0 0"><a href="${escapeHtml(link)}" style="background:#111;color:#fff;padding:10px 16px;text-decoration:none;border-radius:4px;display:inline-block">Open the order</a></p>
</div>`;

  return { subject, text, html };
}
