import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { AuthenticatedUser, UserRole } from '../../../common/auth/roles.js';
import { toCents } from '../../../common/domain/money.js';
import {
  BusinessRuleError,
  ConflictError,
  EntityNotFoundError,
  InsufficientStockError,
  PaymentNotConfiguredError,
  StoreClosedError,
} from '../../../common/errors/domain.errors.js';
import { ProductRepository } from '../../catalog/domain/product.js';
import { SettingsService } from '../../settings/application/settings.service.js';
import { finalPrice } from '../../catalog/domain/pricing.js';
import {
  CHECKOUT_POLICY,
  CartItem,
  CheckoutConfig,
  CheckoutIntent,
  CheckoutIntentPromo,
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
import { BinancePayGateway } from '../domain/binance-pay-gateway.js';
import { PaymentGateway } from '../domain/payment-gateway.js';
import { OrderDocumentsService, OrderPdf } from './order-documents.service.js';
import { OrderPlacementService } from './order-placement.service.js';
import { PagoMovilService } from './pago-movil.service.js';
import { QuoteService } from './quote.service.js';

const STOREFRONT_ACTOR = 'storefront';

export interface BinancePaymentCreated {
  /** Opaque reference to confirm the payment once the customer comes back. */
  reference: string;
  checkoutUrl: string;
  amount: number;
  currency: string;
}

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
    private readonly binance: BinancePayGateway,
    private readonly orders: OrderRepository,
    private readonly products: ProductRepository,
    private readonly documents: OrderDocumentsService,
    private readonly settings: SettingsService,
    private readonly pagoMovil: PagoMovilService,
    @Inject(CHECKOUT_POLICY) private readonly policy: CheckoutPolicy,
  ) {}

  /** Public checkout settings the storefront needs: currency, shipping rules and the PayPal client id. */
  public async config(): Promise<CheckoutConfig> {
    const shipping = await this.settings.shippingPolicy();
    return {
      ...this.policy,
      freeShippingThreshold: shipping.freeFromEnabled ? shipping.freeFrom : null,
      binanceEnabled: this.binance.enabled,
      pagoMovil: await this.pagoMovil.config(),
    };
  }

  public quote(
    items: CartItem[],
    promoCode?: string,
    user?: AuthenticatedUser,
  ): Promise<Quote> {
    return this.quotes.quote(items, { promoCode, userId: user?.id });
  }

  /** "Contact to pay": the order is saved as pending and the store reaches out to agree the payment. */
  public async placeContactOrder(
    command: {
      items: CartItem[];
      shipping: ShippingDetails;
      contactChannel: ContactChannel;
      promoCode?: string;
    },
    user?: AuthenticatedUser,
  ): Promise<Order> {
    await this.requireOpen(user);
    const { quote, appliedPromo } = await this.quotes.quoteWithPromo(
      command.items,
      {
        promoCode: command.promoCode,
        userId: user?.id,
        customerEmail: command.shipping.email,
      },
    );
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
      promo: appliedPromo,
      enforcePromoLimit: true,
      // Nothing is paid yet: the units are taken from stock when the admin takes the order in the back office.
      reserveStock: false,
    });
  }

  /** The customer already sent the bolívares: the order is saved pending with the amount fixed at today's rate, and the store marks it paid after checking its statement. */
  public async placePagoMovilOrder(
    command: {
      items: CartItem[];
      shipping: ShippingDetails;
      reference: string;
      bankCode: string;
      phone: string;
      promoCode?: string;
    },
    user?: AuthenticatedUser,
  ): Promise<Order> {
    await this.requireOpen(user);
    const pagoMovil = await this.pagoMovil.config();
    if (!pagoMovil) {
      throw new PaymentNotConfiguredError();
    }
    const { quote, appliedPromo } = await this.quotes.quoteWithPromo(
      command.items,
      {
        promoCode: command.promoCode,
        userId: user?.id,
        customerEmail: command.shipping.email,
      },
    );
    if (toCents(quote.total) <= 0) {
      throw new BusinessRuleError(
        'Orders with zero total cannot be paid with Pago Móvil',
        'zero_total_not_payable',
      );
    }
    return this.placement.place({
      lines: quote.lines,
      shippingCost: quote.shippingCost,
      shipping: command.shipping,
      payment: {
        method: PaymentMethod.PagoMovil,
        // Banks number their references on their own, so the bank is part of what makes it unique (the column is unique).
        transactionId: `${command.bankCode}-${command.reference}`,
        payerEmail: null,
        contactChannel: null,
        pagoMovil: {
          amountVes: this.pagoMovil.toBolivares(quote.total, pagoMovil.rate),
          rate: pagoMovil.rate,
          bankCode: command.bankCode,
          phone: command.phone,
        },
      },
      status: OrderStatus.Pending,
      userId: user?.id ?? null,
      actor: user?.username ?? STOREFRONT_ACTOR,
      promo: appliedPromo,
      enforcePromoLimit: true,
      // Nothing is confirmed yet: like "contact to pay", the stock is taken when the admin marks the order paid.
      reserveStock: false,
    });
  }

  /** Step 1 of PayPal: price the cart server-side and open a PayPal order for exactly that amount. */
  public async createPaypalPayment(
    command: { items: CartItem[]; shipping: ShippingDetails; promoCode?: string },
    user?: AuthenticatedUser,
  ): Promise<PaypalPaymentCreated> {
    await this.requireOpen(user);
    const { quote, appliedPromo } = await this.quotes.quoteWithPromo(
      command.items,
      {
        promoCode: command.promoCode,
        userId: user?.id,
        customerEmail: command.shipping.email,
      },
    );
    if (toCents(quote.total) <= 0) {
      throw new BusinessRuleError(
        'Orders with zero total cannot be paid with PayPal',
        'zero_total_not_payable',
      );
    }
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
      discount: quote.promoDiscount,
      shippingCost: quote.shippingCost,
      total: quote.total,
    });

    await this.openIntent(
      'paypal',
      payment.providerOrderId,
      quote,
      appliedPromo,
      command.shipping,
      quote.currency,
      user,
    );
    return {
      providerOrderId: payment.providerOrderId,
      amount: quote.total,
      currency: quote.currency,
    };
  }

  /**
   * Binance Pay step 1: price the cart server-side, open a Binance order for exactly that amount and send back
   * the page where the customer pays. The amount is the dollar total charged in a dollar-pegged coin (USDT).
   */
  public async createBinancePayment(
    command: { items: CartItem[]; shipping: ShippingDetails; promoCode?: string },
    storefront: {
      returnUrl: (reference: string) => string;
      cancelUrl: string;
      webhookUrl?: string;
      currency: string;
    },
    user?: AuthenticatedUser,
  ): Promise<BinancePaymentCreated> {
    await this.requireOpen(user);
    if (!this.binance.enabled) {
      throw new PaymentNotConfiguredError();
    }
    const { quote, appliedPromo } = await this.quotes.quoteWithPromo(
      command.items,
      {
        promoCode: command.promoCode,
        userId: user?.id,
        customerEmail: command.shipping.email,
      },
    );
    if (toCents(quote.total) <= 0) {
      throw new BusinessRuleError(
        'Orders with zero total cannot be paid with Binance Pay',
        'zero_total_not_payable',
      );
    }
    const reference = randomUUID().replaceAll('-', '');
    const checkout = await this.binance.createOrder({
      merchantTradeNo: reference,
      amount: quote.total,
      currency: storefront.currency,
      description: 'Baddies order',
      returnUrl: storefront.returnUrl(reference),
      cancelUrl: storefront.cancelUrl,
      webhookUrl: storefront.webhookUrl,
    });
    await this.openIntent(
      'binance',
      reference,
      quote,
      appliedPromo,
      command.shipping,
      storefront.currency,
      user,
    );
    return {
      reference,
      checkoutUrl: checkout.checkoutUrl,
      amount: quote.total,
      currency: storefront.currency,
    };
  }

  /**
   * Binance Pay step 2, called when the customer comes back (and by Binance's notification): asks Binance whether the
   * order is paid, checks the amount and creates the paid order. Idempotent; a payment not completed yet answers 422
   * `payment_not_completed` so the storefront can wait and ask again.
   */
  public async confirmBinancePayment(
    reference: string,
    user?: AuthenticatedUser,
    options: { skipOwnerCheck?: boolean } = {},
  ): Promise<Order> {
    const intent = await this.intents.findByProviderOrderId(reference);
    const isOwner =
      options.skipOwnerCheck || !intent?.userId || intent.userId === user?.id;
    if (!intent || intent.provider !== 'binance' || !isOwner) {
      throw new EntityNotFoundError('Payment', reference);
    }
    if (intent.status === 'completed' && intent.orderId) {
      return this.requireOrder(intent.orderId);
    }

    const state = await this.binance.queryOrder(reference);
    if (state.status !== 'paid') {
      throw new BusinessRuleError(
        state.status === 'closed'
          ? 'The payment was cancelled or expired'
          : 'The payment is not completed yet',
        'payment_not_completed',
      );
    }
    if (
      toCents(state.amount) !== toCents(intent.amount) ||
      state.currency !== intent.currency
    ) {
      await this.intents.fail(intent.id);
      this.logger.error(
        `Amount mismatch on Binance order ${reference}: paid ${state.amount} ${state.currency}, expected ${intent.amount} ${intent.currency}. Refund manually.`,
      );
      throw new ConflictError(
        'The paid amount does not match the order',
        'amount_mismatch',
      );
    }

    if (!(await this.intents.claim(intent.id))) {
      const current = await this.intents.findByProviderOrderId(reference);
      if (current?.status === 'completed' && current.orderId) {
        return this.requireOrder(current.orderId);
      }
      throw new ConflictError(
        'This payment is already being processed',
        'payment_in_progress',
      );
    }
    const payment: OrderPayment = {
      method: PaymentMethod.Binance,
      transactionId: state.transactionId,
      payerEmail: null,
      contactChannel: null,
    };
    return this.placePaidOrder(intent, payment, user);
  }

  /** Binance's payment notification. Its content is not trusted: it only says which order to re-check with Binance. */
  public async handleBinanceNotification(reference: string): Promise<void> {
    try {
      await this.confirmBinancePayment(reference, undefined, {
        skipOwnerCheck: true,
      });
    } catch (error) {
      this.logger.warn(
        `Binance notification for ${reference} did not complete an order: ${(error as Error).message}`,
      );
    }
  }

  /**
   * While the store is "under construction" nobody can start a purchase, except an admin (who sees the store and can
   * try the checkout). Only the *start* of a purchase is checked: a payment already underway (PayPal approved,
   * Binance paid) must still finish, or the customer would have paid and have no order.
   */
  private async requireOpen(user?: AuthenticatedUser): Promise<void> {
    if (user?.role !== UserRole.Admin && (await this.settings.maintenance())) {
      throw new StoreClosedError();
    }
  }

  private async openIntent(
    provider: 'paypal' | 'binance',
    providerOrderId: string,
    quote: Quote,
    promo: CheckoutIntentPromo | null,
    shipping: ShippingDetails,
    currency: string,
    user?: AuthenticatedUser,
  ): Promise<void> {
    await this.intents.create({
      provider,
      providerOrderId,
      items: quote.lines.map((line) => ({
        variantId: line.variantId,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        productId: line.productId,
        name: line.name,
        sku: line.sku,
        image: line.image,
      })),
      promo,
      shipping,
      shippingCost: quote.shippingCost,
      amount: quote.total,
      currency,
      userId: user?.id ?? null,
    });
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
    if (
      !intent ||
      intent.provider !== 'paypal' ||
      (intent.userId && intent.userId !== user?.id)
    ) {
      throw new EntityNotFoundError('Payment', providerOrderId);
    }
    if (intent.status === 'completed' && intent.orderId) {
      return this.requireOrder(intent.orderId);
    }
    if (!(await this.intents.claim(intent.id))) {
      if (intent.status === 'failed') {
        throw new ConflictError(
          'This payment could not be completed. Please contact us.',
          'payment_failed',
        );
      }
      throw new ConflictError(
        'This payment is already being processed',
        'payment_in_progress',
      );
    }

    const captured = await this.capture(intent);

    if (captured.status !== 'completed') {
      await this.intents.release(intent.id);
      throw new BusinessRuleError(
        'The payment was not completed',
        'payment_not_completed',
      );
    }
    if (
      toCents(captured.amount) !== toCents(intent.amount) ||
      captured.currency !== intent.currency
    ) {
      await this.intents.fail(intent.id);
      this.logger.error(
        `Amount mismatch on ${providerOrderId}: captured ${captured.amount} ${captured.currency}, expected ${intent.amount} ${intent.currency}. Refund manually.`,
      );
      throw new ConflictError(
        'The captured amount does not match the order',
        'amount_mismatch',
      );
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
   * Confirmation lookup. Orders of signed-in customers are private to them (and admins).
   * Guest orders are reachable by their unguessable id, so anyone holding the link (and not an admin)
   * gets a trimmed copy without the shipping address or payer data.
   */
  public async getOrder(id: string, user?: AuthenticatedUser): Promise<Order> {
    const order = await this.requireOrder(id);
    const isAdmin = user?.role === UserRole.Admin;
    if (order.userId) {
      if (order.userId !== user?.id && !isAdmin) {
        throw new EntityNotFoundError('Order', id);
      }
      return order;
    }
    return isAdmin ? order : this.withoutPersonalData(order);
  }

  private withoutPersonalData(order: Order): Order {
    return {
      ...order,
      customerId: null,
      shipping: null,
      payment: order.payment
        ? {
            ...order.payment,
            payerEmail: null,
            transactionId: null,
            ...(order.payment.pagoMovil
              ? { pagoMovil: { ...order.payment.pagoMovil, phone: '' } }
              : {}),
          }
        : null,
    };
  }

  /** The order's PDF, with the same visibility rules as the confirmation. */
  public async getOrderPdf(
    id: string,
    user?: AuthenticatedUser,
  ): Promise<OrderPdf> {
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
      promo: intent.promo,
      enforcePromoLimit: false,
    };
    const complete = (order: Order) =>
      this.intents.complete(intent.id, order.id);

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
    const byId = new Map(
      variants.map((variant) => [variant.variantId, variant]),
    );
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
