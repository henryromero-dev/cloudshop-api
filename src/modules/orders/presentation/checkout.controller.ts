import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  StreamableFile,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Public } from '../../../common/auth/decorators.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import type { Env } from '../../../config/env.js';
import { CheckoutService } from '../application/checkout.service.js';
import { STORE_CURRENCY } from '../domain/checkout.js';
import {
  BinancePaymentRequestDto,
  ContactOrderRequestDto,
  PagoMovilOrderRequestDto,
  PaypalPaymentRequestDto,
  QuoteRequestDto,
} from './orders.dto.js';

const CHECKOUT_THROTTLE = { default: { limit: 30, ttl: 60_000 } };

/**
 * Storefront checkout. Anonymous visitors can buy; sending a bearer token links the order to the account.
 */
@ApiTags('checkout')
@ApiBearerAuth()
@Public()
@Throttle(CHECKOUT_THROTTLE)
@Controller('checkout')
export class CheckoutController {
  constructor(
    private readonly checkout: CheckoutService,
    private readonly settings: ConfigService<Env, true>,
  ) {}

  @Get('config')
  public config() {
    return this.checkout.config();
  }

  /** Prices a cart: unit prices, shipping and total, decided by the server. */
  @HttpCode(HttpStatus.OK)
  @Post('quote')
  public quote(
    @Body() body: QuoteRequestDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.checkout.quote(body.items, body.promoCode, user);
  }

  /** "Contact to pay" order: saved as pending, the store contacts the customer. */
  @Post('orders')
  public placeContactOrder(
    @Body() body: ContactOrderRequestDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.checkout.placeContactOrder(body, user);
  }

  /** Pago Móvil: the customer already sent the money and gives the bank reference; saved as pending until the store confirms it. */
  @Post('pago-movil/orders')
  public placePagoMovilOrder(
    @Body() body: PagoMovilOrderRequestDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.checkout.placePagoMovilOrder(body, user);
  }

  /** PayPal step 1: returns the PayPal order id for the buttons' `createOrder`. */
  @Post('paypal/orders')
  public createPaypalOrder(
    @Body() body: PaypalPaymentRequestDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.checkout.createPaypalPayment(body, user);
  }

  /** PayPal step 2: call from the buttons' `onApprove`. Idempotent. */
  @HttpCode(HttpStatus.OK)
  @Post('paypal/orders/:providerOrderId/capture')
  public capturePaypalOrder(
    @Param('providerOrderId') providerOrderId: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.checkout.capturePaypalPayment(providerOrderId, user);
  }

  /** Binance Pay step 1: returns the Binance page where the customer pays. */
  @Post('binance/orders')
  public createBinanceOrder(
    @Body() body: BinancePaymentRequestDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const storefront = this.settings
      .get('STOREFRONT_URL', { infer: true })
      .replace(/\/$/, '');
    const apiUrl = this.settings
      .get('PUBLIC_API_URL', { infer: true })
      ?.replace(/\/$/, '');
    return this.checkout.createBinancePayment(
      body,
      {
        returnUrl: (reference) =>
          `${storefront}/checkout/binance?ref=${reference}`,
        cancelUrl: `${storefront}/checkout`,
        webhookUrl: apiUrl
          ? `${apiUrl}/api/checkout/binance/webhook`
          : undefined,
        currency:
          this.settings.get('BINANCE_PAY_CURRENCY', { infer: true }) ??
          STORE_CURRENCY,
      },
      user,
    );
  }

  /** Binance Pay step 2: the storefront calls it when the customer comes back; repeat until it stops answering 422. Idempotent. */
  @HttpCode(HttpStatus.OK)
  @Post('binance/orders/:reference/confirm')
  public confirmBinanceOrder(
    @Param('reference') reference: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.checkout.confirmBinancePayment(reference, user);
  }

  /** Binance's payment notification. Always answers success; the order is only created after re-checking with Binance. */
  @HttpCode(HttpStatus.OK)
  @Post('binance/webhook')
  public async binanceWebhook(@Body() body: unknown) {
    const reference = referenceFrom(body);
    if (reference) {
      await this.checkout.handleBinanceNotification(reference);
    }
    return { returnCode: 'SUCCESS', returnMessage: null };
  }

  /** The order's PDF (generated when the order was created). Same visibility as the confirmation. */
  @Get('orders/:id/pdf')
  public async getOrderPdf(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const pdf = await this.checkout.getOrderPdf(id, user);
    return new StreamableFile(pdf.data, {
      type: 'application/pdf',
      disposition: `attachment; filename="${pdf.filename}"`,
      length: pdf.data.length,
    });
  }

  @Get('orders/:id')
  public getOrder(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.checkout.getOrder(id, user);
  }
}

const REFERENCE = /^[a-f0-9]{32}$/;

/** Binance sends `{ bizType, bizStatus, data: "<json with merchantTradeNo>" }`. Only a well-formed reference is used. */
function referenceFrom(body: unknown): string | null {
  try {
    const data = (body as { data?: unknown })?.data;
    const parsed =
      typeof data === 'string'
        ? (JSON.parse(data) as { merchantTradeNo?: unknown })
        : (data as { merchantTradeNo?: unknown });
    const reference = parsed?.merchantTradeNo;
    return typeof reference === 'string' && REFERENCE.test(reference)
      ? reference
      : null;
  } catch {
    return null;
  }
}
