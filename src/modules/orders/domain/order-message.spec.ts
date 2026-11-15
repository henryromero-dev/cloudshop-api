import { describe, expect, it } from 'vitest';
import { OrderStatus } from './order.js';
import { ChatAvailability, chatAvailability, newChatAttachmentKey, shouldNotify } from './order-message.js';

describe('chatAvailability', () => {
  it.each([OrderStatus.Pending, OrderStatus.Paid, OrderStatus.Shipped])('is open while the order is %s', (status) => {
    expect(chatAvailability({ userId: 'u-1', status })).toBe(ChatAvailability.Open);
  });

  it.each([OrderStatus.Delivered, OrderStatus.Cancelled])('is read-only once the order is %s', (status) => {
    expect(chatAvailability({ userId: 'u-1', status })).toBe(ChatAvailability.Closed);
  });

  it('does not exist for an order placed without an account, whatever its status', () => {
    expect(chatAvailability({ userId: null, status: OrderStatus.Pending })).toBe(ChatAvailability.Unavailable);
    expect(chatAvailability({ userId: null, status: OrderStatus.Cancelled })).toBe(ChatAvailability.Unavailable);
  });
});

describe('shouldNotify', () => {
  const now = new Date('2026-11-15T12:00:00Z');

  it('notifies the first message of a side', () => {
    expect(shouldNotify(null, now)).toBe(true);
  });

  it('stays quiet for the next messages of the same side for a while, then notifies again', () => {
    expect(shouldNotify(new Date('2026-11-15T11:55:00Z'), now)).toBe(false);
    expect(shouldNotify(new Date('2026-11-15T11:50:00Z'), now)).toBe(true);
    expect(shouldNotify(new Date('2026-11-15T09:00:00Z'), now)).toBe(true);
  });
});

describe('newChatAttachmentKey', () => {
  it('lives under the order, is unique, and is a key the file storage accepts', () => {
    const first = newChatAttachmentKey('6b0b9f00-b7f5-424f-8d4e-0123456789ab');
    expect(first).toMatch(/^chat\/6b0b9f00-b7f5-424f-8d4e-0123456789ab\/[0-9a-f-]{36}\.webp$/);
    expect(newChatAttachmentKey('6b0b9f00-b7f5-424f-8d4e-0123456789ab')).not.toBe(first);
  });
});
