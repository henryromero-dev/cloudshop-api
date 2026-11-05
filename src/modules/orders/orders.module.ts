import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { MediaModule } from '../media/media.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import { CheckoutService } from './application/checkout.service.js';
import { OrderDocumentsService } from './application/order-documents.service.js';
import { OrderPlacementService } from './application/order-placement.service.js';
import { OrdersAdminService } from './application/orders-admin.service.js';
import { QuoteService } from './application/quote.service.js';
import { CHECKOUT_POLICY, CheckoutPolicy, STORE_CURRENCY } from './domain/checkout.js';
import { CheckoutIntentRepository } from './domain/checkout-intent.repository.js';
import { OrderRepository } from './domain/order.js';
import { OrderDocumentRenderer } from './domain/order-document.js';
import { PaymentGateway } from './domain/payment-gateway.js';
import { DrizzleCheckoutIntentRepository } from './infrastructure/drizzle-checkout-intent.repository.js';
import { DrizzleOrderRepository } from './infrastructure/drizzle-order.repository.js';
import { PaypalPaymentGateway } from './infrastructure/paypal-payment-gateway.js';
import { PdfkitOrderDocumentRenderer } from './infrastructure/pdfkit-order-document.renderer.js';
import { CheckoutController } from './presentation/checkout.controller.js';
import { AdminOrdersController, MyOrdersController } from './presentation/orders.controller.js';

@Module({
  imports: [CatalogModule, CustomersModule, MediaModule],
  controllers: [CheckoutController, MyOrdersController, AdminOrdersController],
  providers: [
    QuoteService,
    OrderPlacementService,
    OrderDocumentsService,
    CheckoutService,
    OrdersAdminService,
    { provide: OrderRepository, useClass: DrizzleOrderRepository },
    { provide: CheckoutIntentRepository, useClass: DrizzleCheckoutIntentRepository },
    { provide: PaymentGateway, useClass: PaypalPaymentGateway },
    { provide: OrderDocumentRenderer, useClass: PdfkitOrderDocumentRenderer },
    {
      provide: CHECKOUT_POLICY,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): CheckoutPolicy => ({
        currency: STORE_CURRENCY,
        freeShippingThreshold: config.get('FREE_SHIPPING_THRESHOLD', { infer: true }),
        flatShippingCost: config.get('FLAT_SHIPPING_COST', { infer: true }),
        paypalClientId:
          config.get('PAYPAL_CLIENT_ID', { infer: true }) && config.get('PAYPAL_CLIENT_SECRET', { infer: true })
            ? (config.get('PAYPAL_CLIENT_ID', { infer: true }) as string)
            : null,
      }),
    },
  ],
  exports: [OrderRepository],
})
export class OrdersModule {}
