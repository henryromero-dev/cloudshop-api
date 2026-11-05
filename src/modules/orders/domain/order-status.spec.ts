import { describe, expect, it } from 'vitest';
import { OrderStatus, canMoveTo } from './order.js';

describe('canMoveTo', () => {
  it('lets an order move forward, skipping steps when the store settled things outside the system', () => {
    expect(canMoveTo(OrderStatus.Pending, OrderStatus.Paid)).toBe(true);
    expect(canMoveTo(OrderStatus.Pending, OrderStatus.Shipped)).toBe(true);
    expect(canMoveTo(OrderStatus.Paid, OrderStatus.Delivered)).toBe(true);
  });

  it('never moves backwards', () => {
    expect(canMoveTo(OrderStatus.Paid, OrderStatus.Pending)).toBe(false);
    expect(canMoveTo(OrderStatus.Shipped, OrderStatus.Paid)).toBe(false);
  });

  it('can be cancelled until it is delivered, and then nothing changes anymore', () => {
    expect(canMoveTo(OrderStatus.Pending, OrderStatus.Cancelled)).toBe(true);
    expect(canMoveTo(OrderStatus.Shipped, OrderStatus.Cancelled)).toBe(true);
    expect(canMoveTo(OrderStatus.Delivered, OrderStatus.Cancelled)).toBe(false);
    expect(canMoveTo(OrderStatus.Cancelled, OrderStatus.Pending)).toBe(false);
  });

  it('allows saving an order without changing its status', () => {
    expect(canMoveTo(OrderStatus.Delivered, OrderStatus.Delivered)).toBe(true);
    expect(canMoveTo(OrderStatus.Cancelled, OrderStatus.Cancelled)).toBe(true);
  });
});
