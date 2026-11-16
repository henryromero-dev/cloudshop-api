import { describe, expect, it } from 'vitest';
import { Order } from './order.js';
import { buildChatNotification } from './order-chat-notification.js';

const order = {
  id: 'o-1',
  number: 'BD-1001',
  shipping: { cost: 0, details: { firstName: 'Bea', lastName: 'Buyer', email: 'bea@example.com' } },
} as unknown as Order;

const build = (overrides: Partial<Parameters<typeof buildChatNotification>[0]> = {}) =>
  buildChatNotification({
    order,
    body: 'Hola, ¿cuándo llega?',
    hasAttachment: false,
    storeName: 'Baddies',
    baseUrl: 'https://shop.test/',
    ...overrides,
  });

describe('buildChatNotification', () => {
  it("tells the customer the store replied, and links to their order", () => {
    const email = build({ body: 'Sale mañana' });

    expect(email.subject).toBe('Baddies: new reply on your order BD-1001');
    expect(email.text).toContain('Baddies replied on your order BD-1001');
    expect(email.text).toContain('Open your order: https://shop.test/orders/o-1');
  });

  it('says a picture came with it, also when that is all there is', () => {
    const email = build({ body: '', hasAttachment: true });

    expect(email.text).toContain('A picture is attached.');
    expect(email.html).not.toContain('<blockquote');
  });

  it('cuts a long message, so the email is a notice and not a copy of the conversation', () => {
    const email = build({ body: 'a'.repeat(1000) });

    expect(email.text).toContain(`${'a'.repeat(300)}…`);
    expect(email.text).not.toContain('a'.repeat(301));
  });

  it('escapes what the customer typed, since it ends up inside HTML', () => {
    const email = build({ body: '<script>alert("x")</script>' });

    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('&lt;script&gt;');
  });

  it('does not need the shipping details of the order, which a reply never shows', () => {
    const email = build({ order: { ...order, shipping: null } as unknown as Order });

    expect(email.text).toContain('Baddies replied on your order BD-1001');
  });
});
