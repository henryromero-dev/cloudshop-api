import { beforeEach, describe, expect, it } from 'vitest';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { UnitOfWork } from '../../../common/domain/unit-of-work.js';
import { BusinessRuleError, EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { PromotionsService } from '../../promotions/application/promotions.service.js';
import { Order, OrderRepository, OrderStatus } from '../domain/order.js';
import { OrderChatService } from './order-chat.service.js';
import { OrderDocumentsService } from './order-documents.service.js';
import { OrderReceiptService } from './order-receipt.service.js';

const owner = { id: 'u-1', username: 'ana', role: 'customer' } as AuthenticatedUser;
const stranger = { id: 'u-2', username: 'bea', role: 'customer' } as AuthenticatedUser;

const order = (overrides: Partial<Order> = {}): Order =>
  ({
    id: 'o-1',
    number: 'BD-1',
    userId: 'u-1',
    customerId: 'c-1',
    status: OrderStatus.Shipped,
    items: [{ id: 'i-1', variantId: 'v-1', productId: 'p-1', name: 'Tee', sku: 'T', image: '', quantity: 2, price: 10, discount: 0, tax: 0, total: 20 }],
    subtotal: 20,
    discount: 0,
    tax: 0,
    total: 20,
    stockReserved: true,
    ...overrides,
  }) as unknown as Order;

describe('OrderReceiptService', () => {
  let stored: Order | null;
  let delivered: string[];
  let regenerated: Order[];
  let noted: Order[];
  let approvedOrders: string[];
  let service: OrderReceiptService;

  beforeEach(() => {
    stored = order();
    delivered = [];
    regenerated = [];
    noted = [];
    approvedOrders = [];
    const orders = {
      findById: async () => stored,
      markDelivered: async () => {
        if (stored?.status !== OrderStatus.Shipped) {
          return false;
        }
        delivered.push('o-1');
        stored = { ...stored, status: OrderStatus.Delivered } as Order;
        return true;
      },
    } as unknown as OrderRepository;
    const documents = { tryGenerate: async (placed: Order) => void regenerated.push(placed) } as unknown as OrderDocumentsService;
    const chat = { tryPostStatusChange: async (placed: Order) => void noted.push(placed) } as unknown as OrderChatService;
    const unitOfWork: UnitOfWork = { run: async <T>(work: () => Promise<T>) => work() };
    const promotions = { approveForOrder: async (id: string) => void approvedOrders.push(id) } as unknown as PromotionsService;
    service = new OrderReceiptService(orders, documents, chat, unitOfWork, promotions);
  });

  it('makes a shipped order delivered, changing nothing else about it', async () => {
    const result = await service.markReceived('o-1', owner);

    expect(result.status).toBe(OrderStatus.Delivered);
    expect(delivered).toEqual(['o-1']);
    expect(result.total).toBe(20);
    expect(result.stockReserved).toBe(true);
    expect(result.items).toHaveLength(1);
  });

  it('does not bring back an order the store cancelled while the customer was pressing the button', async () => {
    const orders = (service as unknown as { orders: { findById: () => Promise<Order | null>; markDelivered: () => Promise<boolean> } }).orders;
    const reads = [order(), order({ status: OrderStatus.Cancelled })];
    orders.findById = async () => reads.shift() ?? stored;
    orders.markDelivered = async () => false;

    await expect(service.markReceived('o-1', owner)).rejects.toMatchObject({ code: 'order_not_shipped' });
    expect(regenerated).toHaveLength(0);
    expect(noted).toHaveLength(0);
  });

  it('refreshes the PDF and notes the change in the chat', async () => {
    await service.markReceived('o-1', owner);

    expect(regenerated).toHaveLength(1);
    expect(noted).toHaveLength(1);
    expect(approvedOrders).toEqual(['o-1']);
  });

  it('does nothing when it was already delivered', async () => {
    stored = order({ status: OrderStatus.Delivered });

    const same = await service.markReceived('o-1', owner);

    expect(same.status).toBe(OrderStatus.Delivered);
    expect(delivered).toHaveLength(0);
    expect(noted).toHaveLength(0);
  });

  it.each([OrderStatus.Pending, OrderStatus.Paid, OrderStatus.Cancelled])('refuses an order that is %s, since nothing reached the customer', async (status) => {
    stored = order({ status });

    await expect(service.markReceived('o-1', owner)).rejects.toMatchObject({ code: 'order_not_shipped' });
    await expect(service.markReceived('o-1', owner)).rejects.toBeInstanceOf(BusinessRuleError);
    expect(delivered).toHaveLength(0);
  });

  it('knows nothing of an order that is not theirs, or that does not exist, or has no account', async () => {
    await expect(service.markReceived('o-1', stranger)).rejects.toBeInstanceOf(EntityNotFoundError);
    stored = order({ userId: null });
    await expect(service.markReceived('o-1', owner)).rejects.toBeInstanceOf(EntityNotFoundError);
    stored = null;
    await expect(service.markReceived('o-1', owner)).rejects.toBeInstanceOf(EntityNotFoundError);
    expect(delivered).toHaveLength(0);
  });
});
