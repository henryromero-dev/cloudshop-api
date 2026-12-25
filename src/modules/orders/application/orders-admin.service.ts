import { Injectable } from '@nestjs/common';
import { Page, PageRequest } from '../../../common/domain/page.js';
import { UnitOfWork } from '../../../common/domain/unit-of-work.js';
import {
  BusinessRuleError,
  EntityNotFoundError,
} from '../../../common/errors/domain.errors.js';
import { ProductRepository } from '../../catalog/domain/product.js';
import { CustomerRepository } from '../../customers/domain/customer.js';
import { PromotionsService } from '../../promotions/application/promotions.service.js';
import {
  NewOrderItem,
  Order,
  OrderRepository,
  OrderStatus,
  OrderSummary,
  canMoveTo,
} from '../domain/order.js';
import {
  calculateItemTotal,
  calculateOrderTotals,
} from '../domain/order-pricing.js';
import { OrderMessageRepository } from '../domain/order-message.js';
import { OrderChatService } from './order-chat.service.js';
import { OrderDocumentsService, OrderPdf } from './order-documents.service.js';

export interface AdminOrderItemCommand {
  variantId: string;
  quantity: number;
  discount?: number;
  tax?: number;
}

export interface AdminOrderSummary extends OrderSummary {
  /** Messages from the customer waiting for an answer. */
  unreadMessages: number;
}

export interface AdminOrderCommand {
  customerId: string;
  status: OrderStatus;
  items: AdminOrderItemCommand[];
}

/**
 * Back-office order management. Prices are snapshots: a new item takes the variant's current price,
 * an item that was already on the order keeps the price it was sold at. Admin edits never touch stock.
 * Orders are a record of sales: they can be cancelled, never deleted.
 */
@Injectable()
export class OrdersAdminService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly customers: CustomerRepository,
    private readonly products: ProductRepository,
    private readonly documents: OrderDocumentsService,
    private readonly chat: OrderChatService,
    private readonly messages: OrderMessageRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly promotions: PromotionsService,
  ) {}

  public async listPage(request: PageRequest): Promise<Page<AdminOrderSummary>> {
    const page = await this.orders.list(request);
    const unread = new Map(
      (await this.messages.unreadForOrders(page.items.map((order) => order.id))).map((entry) => [entry.orderId, entry.count]),
    );
    return { ...page, items: page.items.map((order) => ({ ...order, unreadMessages: unread.get(order.id) ?? 0 })) };
  }

  public async get(id: string): Promise<Order> {
    const order = await this.orders.findById(id);
    if (!order) {
      throw new EntityNotFoundError('Order', id);
    }
    return order;
  }

  public pdf(id: string): Promise<OrderPdf> {
    return this.documents.read(id);
  }

  public async create(
    command: AdminOrderCommand,
    actor: string,
  ): Promise<Order> {
    await this.assertCustomer(command.customerId);
    const items = await this.buildItems(command.items, []);
    const created = await this.orders.create(
      {
        customerId: command.customerId,
        userId: null,
        status: command.status,
        items,
        ...calculateOrderTotals(items),
        shipping: null,
        payment: null,
        stockReserved: false,
      },
      actor,
    );
    await this.documents.tryGenerate(created);
    return created;
  }

  public async update(
    id: string,
    command: AdminOrderCommand,
    actor: string,
  ): Promise<Order> {
    const current = await this.get(id);
    if (!canMoveTo(current.status, command.status)) {
      throw new BusinessRuleError(
        `An order cannot go from ${current.status} to ${command.status}`,
        'invalid_status_transition',
      );
    }
    // A retired customer can stay on the orders they already have; only a new assignment must be valid.
    if (command.customerId !== current.customerId) {
      await this.assertCustomer(command.customerId);
    }
    const items = await this.buildItems(command.items, current.items);
    if (
      current.status !== OrderStatus.Pending &&
      linesChanged(current.items, items)
    ) {
      throw new BusinessRuleError(
        'The items of an order can only be edited while it is pending',
        'order_locked',
      );
    }

    // Stock follows the order. A storefront order ("contact to pay") holds no stock while it is pending: the units are
    // taken when the admin takes it (moves it out of pending), and given back if it is cancelled afterwards.
    // Orders made in the back office never touch stock.
    const editedItems = linesChanged(current.items, items);
    const holdsBefore = current.stockReserved;
    const holdsAfter =
      current.payment !== null &&
      command.status !== OrderStatus.Cancelled &&
      (holdsBefore || command.status !== OrderStatus.Pending);
    const updated = await this.unitOfWork.run(async () => {
      if (holdsBefore && (!holdsAfter || editedItems)) {
        await this.products.incrementStock(stockLines(current.items));
      }
      if (holdsAfter && (!holdsBefore || editedItems)) {
        // Throws InsufficientStockError (and rolls everything back) when the units are no longer there.
        await this.products.decrementStock(stockLines(items), {
          sellableOnly: false,
        });
      }
      let promoDiscount = current.promo?.discount ?? 0;
      if (current.promo && editedItems) {
        const netItems = calculateOrderTotals(items).total;
        promoDiscount = await this.promotions.recalculateForPendingOrder(
          id,
          netItems,
          actor,
        );
      }
      const saved = await this.orders.update(
        id,
        {
          customerId: command.customerId,
          status: command.status,
          items,
          ...calculateOrderTotals(
            items,
            current.shipping?.cost ?? 0,
            promoDiscount,
          ),
          promoDiscount,
          stockReserved: holdsAfter,
        },
        actor,
      );
      if (saved && saved.status !== current.status) {
        if (saved.status === OrderStatus.Delivered) {
          await this.promotions.approveForOrder(id, actor);
        } else if (saved.status === OrderStatus.Cancelled) {
          await this.promotions.cancelForOrder(id, actor);
        }
      }
      return saved;
    });
    if (!updated) {
      throw new EntityNotFoundError('Order', id);
    }
    await this.documents.tryGenerate(updated);
    if (updated.status !== current.status) {
      await this.chat.tryPostStatusChange(updated);
    }
    return updated;
  }

  private async assertCustomer(customerId: string): Promise<void> {
    if (!(await this.customers.findById(customerId))) {
      throw new BusinessRuleError(
        `Unknown customer ${customerId}`,
        'unknown_customer',
      );
    }
  }

  private async buildItems(
    commands: AdminOrderItemCommand[],
    existing: {
      variantId: string | null;
      name: string;
      sku: string;
      image: string;
      price: number;
      discount: number;
      tax: number;
    }[],
  ): Promise<NewOrderItem[]> {
    const ids = [...new Set(commands.map((command) => command.variantId))];
    const variants = new Map(
      (await this.products.findPurchasableVariants(ids)).map((variant) => [
        variant.variantId,
        variant,
      ]),
    );
    const previous = new Map(
      existing.flatMap((item) =>
        item.variantId ? [[item.variantId, item] as const] : [],
      ),
    );

    return commands.map((command) => {
      const kept = previous.get(command.variantId);
      const variant = variants.get(command.variantId);
      if (!kept && !variant) {
        throw new BusinessRuleError(
          `Unknown variant ${command.variantId}`,
          'unknown_variant',
        );
      }
      const base = {
        variantId: command.variantId,
        name: kept?.name ?? variant!.name,
        sku: kept?.sku ?? variant!.sku,
        image: kept?.image ?? variant!.image,
        quantity: command.quantity,
        price: kept?.price ?? variant!.price,
        discount: command.discount ?? kept?.discount ?? variant!.discount,
        tax: command.tax ?? kept?.tax ?? variant!.tax,
      };
      return { ...base, total: calculateItemTotal(base) };
    });
  }
}

const linesChanged = (
  current: {
    variantId: string | null;
    quantity: number;
    discount: number;
    tax: number;
  }[],
  next: {
    variantId: string | null;
    quantity: number;
    discount: number;
    tax: number;
  }[],
): boolean => {
  if (current.length !== next.length) return true;
  const before = new Map(current.map((item) => [item.variantId, item]));
  return next.some((item) => {
    const old = before.get(item.variantId);
    return (
      !old ||
      old.quantity !== item.quantity ||
      old.discount !== item.discount ||
      old.tax !== item.tax
    );
  });
};

const stockLines = (items: { variantId: string | null; quantity: number }[]) =>
  items.flatMap((item) =>
    item.variantId
      ? [{ variantId: item.variantId, quantity: item.quantity }]
      : [],
  );
