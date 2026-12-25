import { describe, expect, it } from 'vitest';
import { Order } from './order.js';
import { buildOrderNotification, escapeHtml } from './order-notification.js';

const order = (overrides: Partial<Order> = {}): Order => ({
  id: 'o-1',
  number: 'BD-1001',
  customerId: 'c-1',
  userId: null,
  status: 'paid',
  items: [
    { id: 'i-1', variantId: 'v-1', productId: null, name: 'Classic Crew Tee', sku: 'P01-BLK-S', image: '', quantity: 2, price: 44, discount: 0, tax: 0, total: 88 },
  ],
  subtotal: 88,
  discount: 0,
  promo: null,
  tax: 0,
  total: 93.99,
  shipping: {
    cost: 5.99,
    details: { email: 'bea@example.com', firstName: 'Bea', lastName: 'Buyer', phone: '+1 555 0000', documentId: 'V12345678', address: 'Av. Principal 1', city: 'Caracas', state: 'Distrito Capital', zip: '1010', country: 'VE' },
  },
  payment: { method: 'paypal', transactionId: 'TX-123', payerEmail: 'payer@example.com', contactChannel: null },
  createdAt: new Date('2026-11-04T16:30:00Z'),
  updatedAt: new Date('2026-11-04T16:30:00Z'),
  stockReserved: false,
  createdBy: 'storefront',
  updatedBy: 'storefront',
  ...overrides,
});

const build = (value: Order) =>
  buildOrderNotification({ order: value, storeName: 'Baddies', currency: 'USD', baseUrl: 'https://shop.example.com/' });

describe('buildOrderNotification', () => {
  it('summarizes a paid order with a link to it in the back office', () => {
    const { subject, text, html } = build(order());

    expect(subject).toBe('New order BD-1001: $93.99');
    expect(text).toContain('Customer: Bea Buyer');
    expect(text).toContain('ID: V12345678');
    expect(text).toContain('Payment: PayPal, transaction TX-123');
    expect(text).toContain('2 x Classic Crew Tee (P01-BLK-S) - $88.00');
    expect(text).toContain('Total: $93.99');
    expect(text).toContain('Open the order: https://shop.example.com/backoffice/order/o-1');
    expect(html).toContain('href="https://shop.example.com/backoffice/order/o-1"');
  });

  it('flags a contact-to-pay order as needing the owner to reach out', () => {
    const { subject, text } = build(order({ status: 'pending', payment: { method: 'contact', transactionId: null, payerEmail: null, contactChannel: 'whatsapp' } }));

    expect(subject).toBe('New order BD-1001: $93.99 (payment pending)');
    expect(text).toContain('Payment: Contact to pay: the customer expects to be contacted via whatsapp');
  });

  it('never lets customer-typed text become markup', () => {
    const hostile = order({
      shipping: {
        cost: 0,
        details: { email: 'x@example.com', firstName: '<script>alert(1)</script>', lastName: 'A&B', phone: '1', documentId: 'V12345678', address: '"><img src=x onerror=1>', city: 'C', state: 'Zulia', zip: '1', country: 'VE' },
      },
      items: [{ id: 'i-1', variantId: null, productId: null, name: '<b>Tee</b>', sku: 'S"1', image: '', quantity: 1, price: 10, discount: 0, tax: 0, total: 10 }],
    });
    const { html } = build(hostile);

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<b>Tee</b>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('A&amp;B');
  });

  it('escapes the five HTML-significant characters', () => {
    expect(escapeHtml(`<a href="x">Tom & 'Jerry'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;');
  });
});
