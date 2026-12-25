import { Injectable } from '@nestjs/common';
import { fromCents, roundMoney, toCents } from '../../../common/domain/money.js';
import { UnitOfWork } from '../../../common/domain/unit-of-work.js';
import { ProductRepository } from '../../catalog/domain/product.js';
import { CustomerRepository } from '../../customers/domain/customer.js';
import { PromotionsService } from '../../promotions/application/promotions.service.js';
import { AppliedPromoSnapshot } from '../../promotions/domain/promotion.js';
import { QuoteLine } from '../domain/checkout.js';
import { OrderDocumentsService } from './order-documents.service.js';
import { OrderNotificationsService } from './order-notifications.service.js';
import {
  NewOrderItem,
  Order,
  OrderPayment,
  OrderStatus,
  ShippingDetails,
} from '../domain/order.js';
import { calculateOrderTotals } from '../domain/order-pricing.js';
import { OrderRepository } from '../domain/order.js';

export interface PlaceOrderInput {
  lines: QuoteLine[];
  shippingCost: number;
  shipping: ShippingDetails;
  payment: OrderPayment;
  status: OrderStatus;
  userId: string | null;
  actor: string;
  promo?: AppliedPromoSnapshot | null;
  enforcePromoLimit?: boolean;
  /**
   * When false the stock is left untouched: "contact to pay" orders only take stock once the admin takes them,
   * and a captured payment whose stock ran out waits for the store to handle it.
   */
  reserveStock: boolean;
}

/**
 * Turns a priced cart into a persisted order. Customer lookup, stock reservation, the order itself and any
 * `onPlaced` bookkeeping happen in a single transaction: either all of it is saved or none of it.
 */
@Injectable()
export class OrderPlacementService {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly customers: CustomerRepository,
    private readonly orders: OrderRepository,
    private readonly products: ProductRepository,
    private readonly documents: OrderDocumentsService,
    private readonly notifications: OrderNotificationsService,
    private readonly promotions: PromotionsService,
  ) {}

  public async place(
    input: PlaceOrderInput,
    onPlaced?: (order: Order) => Promise<void>,
  ): Promise<Order> {
    const order = await this.unitOfWork.run(async () => {
      const customer = await this.resolveCustomer(input.shipping, input.actor);
      if (input.reserveStock) {
        await this.products.decrementStock(
          input.lines.map((line) => ({
            variantId: line.variantId,
            quantity: line.quantity,
          })),
        );
      }

      const items: NewOrderItem[] = input.lines.map((line) => ({
        variantId: line.variantId,
        name: line.name,
        sku: line.sku,
        image: line.image,
        quantity: line.quantity,
        price: line.unitPrice,
        discount: 0,
        tax: 0,
        total: roundMoney(line.unitPrice * line.quantity),
      }));

      const promoDiscount = input.promo?.discountAmount ?? 0;
      const itemTotal = fromCents(
        items.reduce((acc, item) => acc + toCents(item.price) * item.quantity, 0),
      );
      const order = await this.orders.create(
        {
          customerId: customer.id,
          userId: input.userId,
          status: input.status,
          items,
          ...calculateOrderTotals(items, input.shippingCost, promoDiscount),
          promo: input.promo
            ? {
                codeId: input.promo.promoCodeId,
                code: input.promo.code,
                discount: promoDiscount,
              }
            : null,
          shipping: { cost: input.shippingCost, details: input.shipping },
          payment: input.payment,
          stockReserved: input.reserveStock,
        },
        input.actor,
      );
      if (input.promo) {
        await this.promotions.recordRedemption({
          snapshot: input.promo,
          orderId: order.id,
          itemTotal,
          userId: input.userId,
          customerEmail: input.shipping.email,
          actor: input.actor,
          enforceLimit: input.enforcePromoLimit ?? true,
        });
      }
      await onPlaced?.(order);
      return order;
    });
    await this.documents.tryGenerate(order);
    // After the transaction, and not awaited: the customer must not wait for the mail provider.
    void this.notifications.tryNotify(order);
    if (input.promo?.promoterId) {
      void this.promotions.tryNotifySaleForOrder(order.id);
    }
    return order;
  }

  private async resolveCustomer(shipping: ShippingDetails, actor: string) {
    const existing = await this.customers.findByEmail(shipping.email);
    if (existing) {
      if (!existing.documentId && shipping.documentId) {
        const updated = await this.customers.update(
          existing.id,
          {
            firstName: existing.firstName,
            lastName: existing.lastName,
            email: existing.email,
            phone: existing.phone,
            documentId: shipping.documentId,
            address: existing.address,
          },
          actor,
        );
        if (updated) {
          return updated;
        }
      }
      return existing;
    }
    return this.customers.createIfAbsent(
      {
        firstName: shipping.firstName,
        lastName: shipping.lastName,
        email: shipping.email,
        phone: shipping.phone,
        documentId: shipping.documentId,
        address: [
          [shipping.address, shipping.city, shipping.state].filter(Boolean).join(', '),
          shipping.zip,
        ]
          .filter(Boolean)
          .join(' '),
      },
      actor,
    );
  }
}
