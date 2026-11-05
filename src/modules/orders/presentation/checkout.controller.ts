import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Public } from '../../../common/auth/decorators.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { CheckoutService } from '../application/checkout.service.js';
import {
  ContactOrderRequestDto,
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
  constructor(private readonly checkout: CheckoutService) {}

  @Get('config')
  public config() {
    return this.checkout.config();
  }

  /** Prices a cart: unit prices, shipping and total, decided by the server. */
  @HttpCode(HttpStatus.OK)
  @Post('quote')
  public quote(@Body() body: QuoteRequestDto) {
    return this.checkout.quote(body.items);
  }

  /** "Contact to pay" order: saved as pending, the store contacts the customer. */
  @Post('orders')
  public placeContactOrder(@Body() body: ContactOrderRequestDto, @CurrentUser() user?: AuthenticatedUser) {
    return this.checkout.placeContactOrder(body, user);
  }

  /** PayPal step 1: returns the PayPal order id for the buttons' `createOrder`. */
  @Post('paypal/orders')
  public createPaypalOrder(@Body() body: PaypalPaymentRequestDto, @CurrentUser() user?: AuthenticatedUser) {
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

  /** The order's PDF (generated when the order was created). Same visibility as the confirmation. */
  @Get('orders/:id/pdf')
  public async getOrderPdf(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthenticatedUser) {
    const pdf = await this.checkout.getOrderPdf(id, user);
    return new StreamableFile(pdf.data, {
      type: 'application/pdf',
      disposition: `attachment; filename="${pdf.filename}"`,
      length: pdf.data.length,
    });
  }

  @Get('orders/:id')
  public getOrder(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthenticatedUser) {
    return this.checkout.getOrder(id, user);
  }
}
