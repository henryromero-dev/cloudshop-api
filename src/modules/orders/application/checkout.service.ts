import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { AuthenticatedUser, UserRole } from '../../../common/auth/roles.js';
import { toCents } from '../../../common/domain/money.js';
import {
  BusinessRuleError,
  ConflictError,
  EntityNotFoundError,
  InsufficientStockError,
} from '../../../common/errors/domain.errors.js';
import { ProductRepository } from '../../catalog/domain/product.js';
import { finalPrice } from '../../catalog/domain/pricing.js';
import {
  CHECKOUT_POLICY,
  CartItem,
  CheckoutConfig,
  CheckoutIntent,
  Quote,
  QuoteLine,
} from '../domain/checkout.js';
import type { CheckoutPolicy } from '../domain/checkout.js';
import { CheckoutIntentRepository } from '../domain/checkout-intent.repository.js';
import {
  ContactChannel,
  Order,
  OrderPayment,
  OrderRepository,
  OrderStatus,
  PaymentMethod,
  ShippingDetails,
} from '../domain/order.js';
import { PaymentGateway } from '../domain/payment-gateway.js';
import { OrderDocumentsService, OrderPdf } from './order-documents.service.js';
import { OrderPlacementService } from './order-placement.service.js';
import { QuoteService } from './quote.service.js';

const STOREFRONT_ACTOR = 'storefront';

export interface PaypalPaymentCreated {
  providerOrderId: string;
  amount: number;
  currency: string;
}

/**
 * Storefront checkout flows. Guests and signed-in customers both can buy; a signed-in user's id is
 * attached to the order so it shows up under "my orders".
 */
@Injectable()
export class CheckoutService {
  private readonly logger = new Logger(CheckoutService.name);

  constructor(
    private readonly quotes: QuoteService,
    private readonly placement: OrderPlacementService,
    private readonly intents: CheckoutIntentRepository,
    private readonly gateway: PaymentGateway,
    private readonly orders: OrderRepository,
    private readonly products: ProductRepository,
    private readonly documents: OrderDocumentsService,
    @Inject(CHECKOUT_POLICY) private readonly policy: CheckoutPolicy,
  ) {}

  /** Public checkout settings the storefront needs: currency, shipping rules and the PayPal client id. */
  public config(): CheckoutConfig {
    return this.policy;
  }

  public quote(items: CartItem[]): Promise<Quote> {
    return this.quotes.quote(items);
  }

  /** "Contact to pay": the order is saved as pending and the store reaches out to agree the payment. */
  public async placeContactOrder(
    command: { items: CartItem[]; shipping: ShippingDetails; contactChannel: ContactChannel },
    user?: AuthenticatedUser,
  ): Promise<Order> {
    const quote = await this.quotes.quote(command.items);
    return this.placement.place({
      lines: quote.lines,
      shippingCost: quote.shippingCost,
      shipping: command.shipping,
      payment: {
        method: PaymentMethod.Contact,
        transactionId: null,
        payerEmail: null,
        contactChannel: command.contactChannel,
      },
      status: OrderStatus.Pending,
      userId: user?.id ?? null,
      actor: user?.username ?? STOREFRONT_ACTOR,
      // Nothing is paid yet: the units are taken from stock when the admin takes the order in the back office.
      reserveStock: false,
    });
  }

  /** Step 1 of PayPal: price the cart server-side and open a PayPal order for exactly that amount. */
  public async createPaypalPayment(
    command: { items: CartItem[]; shipping: ShippingDetails },
    user?: AuthenticatedUser,
  ): Promise<PaypalPaymentCreated> {
    const quote = await this.quotes.quote(command.items);
    const payment = await this.gateway.createPayment({
      reference: randomUUID(),
      currency: quote.currency,
      description: 'Baddies order',
      items: quote.lines.map((line) => ({
        name: line.name,
        sku: line.sku,
        unitPrice: line.unitPrice,
        quantity: line.quantity,
      })),
      itemTotal: quote.itemTotal,
      shippingCost: quote.shippingCost,
      total: quote.total,
    });

    await this.intents.create({
      provider: 'paypal',
      providerOrderId: payment.providerOrderId,
      items: quote.lines.map((line) => ({
        variantId: line.variantId,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        productId: line.productId,
        name: line.name,
        sku: line.sku,
        image: line.image,
      })),
      shipping: command.shipping,
      shippingCost: quote.shippingCost,
      amount: quote.total,
      currency: quote.currency,
      userId: user?.id ?? null,
    });
    return { providerOrderId: payment.providerOrderId, amount: quote.total, currency: quote.currency };
  }

  /**
   * Step 2 of PayPal: capture the approved payment, verify the amount against what we asked for, and
   * create the paid order. Idempotent: repeating the call returns the order that was already created.
   */
  public async capturePaypalPayment(
    providerOrderId: string,
    user?: AuthenticatedUser,
  ): Promise<Order> {
    const intent = await this.intents.findByProviderOrderId(providerOrderId);
    if (!intent || (intent.userId && intent.userId !== user?.id)) {
      throw new EntityNotFoundError('Payment', providerOrderId);
    }
    if (intent.status === 'completed' && intent.orderId) {
      return this.requireOrder(intent.orderId);
    }
    if (!(await this.intents.claim(intent.id))) {
      if (intent.status === 'failed') {
        throw new ConflictError('This payment could not be completed. Please contact us.', 'payment_failed');
      }
      throw new ConflictError('This payment is already being processed', 'payment_in_progress');
    }

    const captured = await this.capture(intent);

    if (captured.status !== 'completed') {
      await this.intents.release(intent.id);
      throw new BusinessRuleError('The payment was not completed', 'payment_not_completed');
    }
    if (toCents(captured.amount) !== toCents(intent.amount) || captured.currency !== intent.currency) {
      await this.intents.fail(intent.id);
      this.logger.error(
        `Amount mismatch on ${providerOrderId}: captured ${captured.amount} ${captured.currency}, expected ${intent.amount} ${intent.currency}. Refund manually.`,
      );
      throw new ConflictError('The captured amount does not match the order', 'amount_mismatch');
    }

    const payment: OrderPayment = {
      method: PaymentMethod.PayPal,
      transactionId: captured.transactionId,
      payerEmail: captured.payerEmail,
      contactChannel: null,
    };
    return this.placePaidOrder(intent, payment, user);
  }

  /**
   * Confirmation lookup. Orders of signed-in customers are private to them (and admins);
   * guest orders are reachable by their unguessable id.
   */
  public async getOrder(id: string, user?: AuthenticatedUser): Promise<Order> {
    const order = await this.requireOrder(id);
    const isOwner = !order.userId || order.userId === user?.id;
    if (!isOwner && user?.role !== UserRole.Admin) {
      throw new EntityNotFoundError('Order', id);
    }
    return order;
  }

  /** The order's PDF, with the same visibility rules as the confirmation. */
  public async getOrderPdf(id: string, user?: AuthenticatedUser): Promise<OrderPdf> {
    await this.getOrder(id, user);
    return this.documents.read(id);
  }

  public listMine(userId: string): Promise<Order[]> {
    return this.orders.listByUser(userId);
  }

  private async capture(intent: CheckoutIntent) {
    try {
      return await this.gateway.capturePayment(intent.providerOrderId);
    } catch (error) {
      await this.intents.release(intent.id);
      throw error;
    }
  }

  private async placePaidOrder(
    intent: CheckoutIntent,
    payment: OrderPayment,
    user?: AuthenticatedUser,
  ): Promise<Order> {
    const lines = await this.linesFromIntent(intent);
    const base = {
      lines,
      shippingCost: intent.shippingCost,
      shipping: intent.shipping,
      payment,
      userId: intent.userId,
      actor: user?.username ?? STOREFRONT_ACTOR,
    };
    const complete = (order: Order) => this.intents.complete(intent.id, order.id);

    try {
      return await this.placement.place(
        { ...base, status: OrderStatus.Paid, reserveStock: true },
        complete,
      );
    } catch (error) {
      if (error instanceof InsufficientStockError) {
        this.logger.error(
          `Payment ${payment.transactionId} captured but stock ran out. Order saved as pending for manual handling.`,
        );
        try {
          return await this.placement.place(
            { ...base, status: OrderStatus.Pending, reserveStock: false },
            complete,
          );
        } catch (fallbackError) {
          await this.intents.release(intent.id);
          throw fallbackError;
        }
      }
      await this.intents.release(intent.id);
      throw error;
    }
  }

  private async linesFromIntent(intent: CheckoutIntent): Promise<QuoteLine[]> {
    const variants = await this.products.findPurchasableVariants(
      intent.items.map((item) => item.variantId),
    );
    const byId = new Map(variants.map((variant) => [variant.variantId, variant]));
    return intent.items.map((item) => {
      const variant = byId.get(item.variantId);
      return {
        variantId: item.variantId,
        productId: item.productId ?? variant?.productId ?? '',
        name: item.name ?? variant?.name ?? 'Unavailable item',
        sku: item.sku ?? variant?.sku ?? '',
        image: item.image ?? variant?.image ?? '',
        unitPrice: item.unitPrice ?? (variant ? finalPrice(variant) : 0),
        quantity: item.quantity,
      };
    });
  }

  private async requireOrder(id: string): Promise<Order> {
    const order = await this.orders.findById(id);
    if (!order) {
      throw new EntityNotFoundError('Order', id);
    }
    return order;
  }
}
