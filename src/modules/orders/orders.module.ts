import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { MediaModule } from '../media/media.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import { MailModule } from '../mail/mail.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { CheckoutService } from './application/checkout.service.js';
import { OrderChatNotificationsService } from './application/order-chat-notifications.service.js';
import { OrderUnreadDigestService } from './application/order-unread-digest.service.js';
import { OrderChatService } from './application/order-chat.service.js';
import { OrderDocumentsService } from './application/order-documents.service.js';
import { OrderNotificationsService } from './application/order-notifications.service.js';
import { OrderReceiptService } from './application/order-receipt.service.js';
import { OrderPlacementService } from './application/order-placement.service.js';
import { OrdersAdminService } from './application/orders-admin.service.js';
import { PagoMovilService } from './application/pago-movil.service.js';
import { QuoteService } from './application/quote.service.js';
import {
  CHECKOUT_POLICY,
  CheckoutPolicy,
  STORE_CURRENCY,
} from './domain/checkout.js';
import { CheckoutIntentRepository } from './domain/checkout-intent.repository.js';
import { OrderRepository } from './domain/order.js';
import { OrderMessageRepository } from './domain/order-message.js';
import { STOREFRONT_BASE_URL } from './domain/order-notification.js';
import { OrderDocumentRenderer } from './domain/order-document.js';
import { BinancePayGateway } from './domain/binance-pay-gateway.js';
import { ExchangeRateGateway } from './domain/exchange-rate.js';
import { PaymentGateway } from './domain/payment-gateway.js';
import { DrizzleCheckoutIntentRepository } from './infrastructure/drizzle-checkout-intent.repository.js';
import { DrizzleOrderMessageRepository } from './infrastructure/drizzle-order-message.repository.js';
import { DrizzleOrderRepository } from './infrastructure/drizzle-order.repository.js';
import { BcvExchangeRateGateway } from './infrastructure/bcv-exchange-rate-gateway.js';
import { BinancePayHttpGateway } from './infrastructure/binance-pay-http-gateway.js';
import { PaypalPaymentGateway } from './infrastructure/paypal-payment-gateway.js';
import { PdfkitOrderDocumentRenderer } from './infrastructure/pdfkit-order-document.renderer.js';
import { CheckoutController } from './presentation/checkout.controller.js';
import {
  AdminMessagesController,
  AdminOrderChatController,
  OrderChatController,
} from './presentation/order-chat.controller.js';
import {
  AdminOrdersController,
  MyOrdersController,
} from './presentation/orders.controller.js';

@Module({
  imports: [CatalogModule, CustomersModule, MediaModule, MailModule, SettingsModule],
  controllers: [
    CheckoutController,
    MyOrdersController,
    AdminOrdersController,
    OrderChatController,
    AdminOrderChatController,
    AdminMessagesController,
  ],
  providers: [
    QuoteService,
    OrderPlacementService,
    OrderDocumentsService,
    OrderNotificationsService,
    CheckoutService,
    PagoMovilService,
    OrderChatService,
    OrderReceiptService,
    OrderChatNotificationsService,
    OrderUnreadDigestService,
    OrdersAdminService,
    { provide: OrderRepository, useClass: DrizzleOrderRepository },
    { provide: OrderMessageRepository, useClass: DrizzleOrderMessageRepository },
    {
      provide: CheckoutIntentRepository,
      useClass: DrizzleCheckoutIntentRepository,
    },
    { provide: PaymentGateway, useClass: PaypalPaymentGateway },
    { provide: BinancePayGateway, useClass: BinancePayHttpGateway },
    { provide: ExchangeRateGateway, useClass: BcvExchangeRateGateway },
    { provide: OrderDocumentRenderer, useClass: PdfkitOrderDocumentRenderer },
    {
      provide: STOREFRONT_BASE_URL,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): string =>
        config.get('STOREFRONT_URL', { infer: true }),
    },
    {
      provide: CHECKOUT_POLICY,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): CheckoutPolicy => ({
        currency: STORE_CURRENCY,
        freeShippingThreshold: config.get('FREE_SHIPPING_THRESHOLD', {
          infer: true,
        }),
        flatShippingCost: config.get('FLAT_SHIPPING_COST', { infer: true }),
        paypalClientId:
          config.get('PAYPAL_CLIENT_ID', { infer: true }) &&
          config.get('PAYPAL_CLIENT_SECRET', { infer: true })
            ? (config.get('PAYPAL_CLIENT_ID', { infer: true }) as string)
            : null,
      }),
    },
  ],
  exports: [OrderRepository],
})
export class OrdersModule {}
