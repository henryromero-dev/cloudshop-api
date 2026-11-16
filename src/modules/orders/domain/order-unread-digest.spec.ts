import { describe, expect, it } from 'vitest';
import { UnreadOverview, digestIsDue } from './order-message.js';
import { buildUnreadDigest } from './order-unread-digest.js';

const overview = (overrides: Partial<UnreadOverview> = {}): UnreadOverview => ({
  threads: [
    { orderId: 'o-1', orderNumber: 'BD-1001', customerName: 'Bea Buyer', unread: 2, lastAt: new Date('2026-11-15T12:00:00Z') },
    { orderId: 'o-2', orderNumber: 'BD-1002', customerName: '', unread: 1, lastAt: new Date('2026-11-15T11:00:00Z') },
  ],
  totalThreads: 2,
  totalMessages: 3,
  ...overrides,
});
const build = (value = overview()) => buildUnreadDigest({ overview: value, storeName: 'Baddies', baseUrl: 'https://shop.test/' });

describe('buildUnreadDigest', () => {
  it('says how many messages wait and in how many conversations', () => {
    const email = build();

    expect(email.subject).toBe('Baddies: 3 unread messages waiting');
    expect(email.text).toContain('You have 3 unread messages in 2 conversations');
  });

  it('lists each conversation with who wrote and a link to its order in the back office', () => {
    const email = build();

    expect(email.text).toContain('- BD-1001 · Bea Buyer · 2 messages: https://shop.test/backoffice/order/o-1#chat');
    expect(email.text).toContain('- BD-1002 · A customer · 1 message: https://shop.test/backoffice/order/o-2#chat');
    expect(email.html).toContain('href="https://shop.test/backoffice/order/o-1#chat"');
  });

  it('links to the whole inbox', () => {
    expect(build().text).toContain('Open the messages: https://shop.test/backoffice/messages');
  });

  it('speaks in the singular when there is one', () => {
    const email = build(overview({ threads: [overview().threads[1]], totalThreads: 1, totalMessages: 1 }));

    expect(email.subject).toBe('Baddies: 1 unread message waiting');
    expect(email.text).toContain('You have 1 unread message in 1 conversation');
  });

  it('counts the conversations that did not fit in the list', () => {
    const email = build(overview({ totalThreads: 15, totalMessages: 30 }));

    expect(email.text).toContain('and 13 more');
  });

  it('escapes the name of the customer, since it ends up inside HTML', () => {
    const email = build(overview({ threads: [{ ...overview().threads[0], customerName: '<script>alert(1)</script>' }], totalThreads: 1, totalMessages: 2 }));

    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('&lt;script&gt;');
  });
});

describe('digestIsDue', () => {
  const now = new Date('2026-11-15T12:00:00Z');

  it('is due when none was ever sent', () => {
    expect(digestIsDue(null, now)).toBe(true);
  });

  it.each([
    ['11:00', false],
    ['08:01', false],
    ['08:00', true],
    ['2026-11-14T00:00', true],
  ])('is %s old enough? %s', (sentAt, due) => {
    const last = sentAt.includes('T') ? new Date(`${sentAt}:00Z`) : new Date(`2026-11-15T${sentAt}:00Z`);

    expect(digestIsDue(last, now)).toBe(due);
  });
});
