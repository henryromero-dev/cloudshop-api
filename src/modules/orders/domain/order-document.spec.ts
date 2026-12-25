import { describe, expect, it } from 'vitest';
import { Order } from './order.js';
import { buildOrderDocument } from './order-document.js';

const order = (overrides: Partial<Order> = {}): Order => ({
  id: 'o-1',
  number: 'BD-1001',
  customerId: 'c-1',
  userId: null,
  status: 'paid',
  items: [
    {
      id: 'i-1',
      variantId: 'v-1',
      productId: null,
      name: 'Classic Crew Tee',
      sku: 'P01-BLK-S',
      image: '',
      quantity: 2,
      price: 44,
      discount: 0,
      tax: 0,
      total: 88,
    },
  ],
  subtotal: 88,
  discount: 0,
  promo: null,
  tax: 0,
  total: 93.99,
  shipping: {
    cost: 5.99,
    details: {
      email: 'bea@example.com',
      firstName: 'Bea',
      lastName: 'Buyer',
      phone: '+1 555 0000',
      documentId: 'V12345678',
      address: 'Av. Principal 1',
      city: 'Caracas',
      state: 'Distrito Capital',
      zip: '1010',
      country: 'VE',
    },
  },
  payment: {
    method: 'paypal',
    transactionId: 'TX-123',
    payerEmail: 'payer@example.com',
    contactChannel: null,
  },
  createdAt: new Date('2026-11-04T16:30:00Z'),
  updatedAt: new Date('2026-11-04T16:30:00Z'),
  stockReserved: false,
  createdBy: 'storefront',
  updatedBy: 'storefront',
  ...overrides,
});

describe('buildOrderDocument', () => {
  it('describes a paid PayPal storefront order', () => {
    const model = buildOrderDocument({
      order: order(),
      currency: 'USD',
      fallbackCustomer: null,
    });

    expect(model).toMatchObject({
      storeName: 'Baddies',
      orderNumber: 'BD-1001',
      status: 'Paid',
      issuedAt: 'Nov 4, 2026, 4:30 PM UTC',
      customer: {
        name: 'Bea Buyer',
        email: 'bea@example.com',
        phone: '+1 555 0000',
        documentId: 'V12345678',
      },
      shipTo: ['Bea Buyer', 'Av. Principal 1', 'Caracas, Distrito Capital 1010', 'VE'],
      payment: {
        method: 'PayPal',
        details: ['Transaction TX-123', 'Payer payer@example.com'],
      },
    });
    expect(model.items[0]).toEqual({
      name: 'Classic Crew Tee',
      sku: 'P01-BLK-S',
      quantity: '2',
      unitPrice: '$44.00',
      discount: '0%',
      tax: '0%',
      total: '$88.00',
    });
    expect(model.totals).toEqual([
      { label: 'Subtotal', value: '$88.00', emphasis: false },
      { label: 'Shipping', value: '$5.99', emphasis: false },
      { label: 'Total', value: '$93.99', emphasis: true },
    ]);
  });

  it('reads an order from before the state existed without a stray comma', () => {
    const legacy = order();
    legacy.shipping!.details.state = '';

    const model = buildOrderDocument({ order: legacy, currency: 'USD', fallbackCustomer: null });

    expect(model.shipTo[2]).toBe('Caracas 1010');
  });

  it('shows free shipping, discount and tax lines only when they apply', () => {
    const model = buildOrderDocument({
      order: order({
        discount: 12.5,
        tax: 4,
        total: 79.5,
        shipping: { ...order().shipping!, cost: 0 },
      }),
      currency: 'USD',
      fallbackCustomer: null,
    });

    expect(model.totals.map((row) => [row.label, row.value])).toEqual([
      ['Subtotal', '$88.00'],
      ['Discount', '-$12.50'],
      ['Tax', '$4.00'],
      ['Shipping', 'Free'],
      ['Total', '$79.50'],
    ]);
  });

  it('describes a contact-to-pay order as pending payment', () => {
    const model = buildOrderDocument({
      order: order({
        status: 'pending',
        payment: {
          method: 'contact',
          transactionId: null,
          payerEmail: null,
          contactChannel: 'whatsapp',
        },
      }),
      currency: 'USD',
      fallbackCustomer: null,
    });

    expect(model.status).toBe('Pending');
    expect(model.payment).toEqual({
      method: 'Contact to pay',
      details: ['We will contact you via whatsapp', 'Payment pending'],
    });
  });

  it('falls back to the customer record for back-office orders without a shipping snapshot', () => {
    const model = buildOrderDocument({
      order: order({ shipping: null, payment: null }),
      currency: 'USD',
      fallbackCustomer: {
        name: 'Emma Johnson',
        email: 'emma@example.com',
        phone: '+1 555 0101',
      },
    });

    expect(model.customer.name).toBe('Emma Johnson');
    expect(model.shipTo).toEqual([]);
    expect(model.payment).toEqual({ method: 'Not specified', details: [] });
    expect(model.totals.some((row) => row.label === 'Shipping')).toBe(false);
  });

  it('formats money in the store currency', () => {
    const model = buildOrderDocument({
      order: order(),
      currency: 'EUR',
      fallbackCustomer: null,
    });
    expect(model.items[0].unitPrice).toBe('€44.00');
  });

  it('prints the applied promo code as its own total row', () => {
    const model = buildOrderDocument({
      order: order({
        promo: { codeId: 'pc-1', code: 'MARIA10', discount: 8.8 },
        total: 85.19,
      }),
      currency: 'USD',
      fallbackCustomer: null,
    });

    expect(model.totals.map((row) => [row.label, row.value])).toEqual([
      ['Subtotal', '$88.00'],
      ['Promo (MARIA10)', '-$8.80'],
      ['Shipping', '$5.99'],
      ['Total', '$85.19'],
    ]);
  });
});
