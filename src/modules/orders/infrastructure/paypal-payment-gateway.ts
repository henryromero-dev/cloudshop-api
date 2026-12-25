import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../config/env.js';
import {
  PaymentGatewayError,
  PaymentNotConfiguredError,
} from '../../../common/errors/domain.errors.js';
import {
  CapturedPayment,
  CreatedPayment,
  PaymentGateway,
  PaymentRequest,
} from '../domain/payment-gateway.js';

const BASE_URLS = {
  sandbox: 'https://api-m.sandbox.paypal.com',
  live: 'https://api-m.paypal.com',
} as const;

const REQUEST_TIMEOUT_MS = 15_000;
const TOKEN_SAFETY_MARGIN_MS = 60_000;

interface PaypalAmount {
  currency_code: string;
  value: string;
}

interface PaypalOrder {
  id: string;
  status: string;
  payer?: { email_address?: string };
  purchase_units?: {
    amount?: PaypalAmount;
    payments?: {
      captures?: { id: string; status: string; amount: PaypalAmount }[];
    };
  }[];
}

const money = (value: number): string => value.toFixed(2);

/**
 * PayPal Orders v2 over plain `fetch` (no SDK needed server-side). Credentials come from
 * PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET; without them every call fails with `PaymentNotConfiguredError` (503).
 */
@Injectable()
export class PaypalPaymentGateway extends PaymentGateway {
  private readonly logger = new Logger(PaypalPaymentGateway.name);
  private readonly baseUrl: string;
  private readonly clientId?: string;
  private readonly clientSecret?: string;
  private token: { value: string; expiresAt: number } | null = null;

  constructor(config: ConfigService<Env, true>) {
    super();
    this.baseUrl = BASE_URLS[config.get('PAYPAL_ENV', { infer: true })];
    this.clientId = config.get('PAYPAL_CLIENT_ID', { infer: true });
    this.clientSecret = config.get('PAYPAL_CLIENT_SECRET', { infer: true });
  }

  public async createPayment(request: PaymentRequest): Promise<CreatedPayment> {
    const amount = (value: number): PaypalAmount => ({
      currency_code: request.currency,
      value: money(value),
    });
    const order = await this.send<PaypalOrder>(
      'POST',
      '/v2/checkout/orders',
      {
        intent: 'CAPTURE',
        purchase_units: [
          {
            reference_id: request.reference,
            description: request.description,
            amount: {
              ...amount(request.total),
              breakdown: {
                item_total: amount(request.itemTotal),
                shipping: amount(request.shippingCost),
                ...(request.discount && request.discount > 0
                  ? { discount: amount(request.discount) }
                  : {}),
              },
            },
            items: request.items.map((item) => ({
              name: item.name.slice(0, 127),
              sku: item.sku.slice(0, 127),
              quantity: String(item.quantity),
              unit_amount: amount(item.unitPrice),
              category: 'PHYSICAL_GOODS',
            })),
          },
        ],
      },
      request.reference,
    );
    return { providerOrderId: order.id };
  }

  public async capturePayment(
    providerOrderId: string,
  ): Promise<CapturedPayment> {
    const order = await this.send<PaypalOrder>(
      'POST',
      `/v2/checkout/orders/${encodeURIComponent(providerOrderId)}/capture`,
      undefined,
      `capture-${providerOrderId}`,
    );
    const capture = order.purchase_units?.[0]?.payments?.captures?.[0];

    let status: CapturedPayment['status'] = 'declined';
    if (order.status === 'COMPLETED' && capture?.status === 'COMPLETED') {
      status = 'completed';
    } else if (capture?.status === 'PENDING') {
      status = 'pending';
    }

    return {
      providerOrderId,
      transactionId: capture?.id ?? '',
      status,
      amount: Number(capture?.amount.value ?? 0),
      currency: capture?.amount.currency_code ?? '',
      payerEmail: order.payer?.email_address ?? null,
    };
  }

  private async send<T>(
    method: 'POST',
    path: string,
    body: unknown,
    requestId: string,
  ): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${await this.accessToken()}`,
        'Content-Type': 'application/json',
        'PayPal-Request-Id': requestId,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }).catch((error: unknown) => {
      this.logger.error(
        `PayPal request ${method} ${path} failed: ${String(error)}`,
      );
      throw new PaymentGatewayError('Could not reach PayPal');
    });

    if (!response.ok) {
      this.logger.error(
        `PayPal ${method} ${path} -> ${response.status}: ${await response.text()}`,
      );
      throw new PaymentGatewayError(
        `PayPal rejected the request (${response.status})`,
      );
    }
    return (await response.json()) as T;
  }

  private async accessToken(): Promise<string> {
    if (!this.clientId || !this.clientSecret) {
      throw new PaymentNotConfiguredError();
    }
    if (this.token && this.token.expiresAt > Date.now()) {
      return this.token.value;
    }

    const credentials = Buffer.from(
      `${this.clientId}:${this.clientSecret}`,
    ).toString('base64');
    const response = await fetch(`${this.baseUrl}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }).catch((error: unknown) => {
      this.logger.error(`PayPal token request failed: ${String(error)}`);
      throw new PaymentGatewayError('Could not reach PayPal');
    });

    if (!response.ok) {
      this.logger.error(`PayPal token request -> ${response.status}`);
      throw new PaymentGatewayError('PayPal rejected the API credentials');
    }
    const data = (await response.json()) as {
      access_token: string;
      expires_in: number;
    };
    this.token = {
      value: data.access_token,
      expiresAt: Date.now() + data.expires_in * 1000 - TOKEN_SAFETY_MARGIN_MS,
    };
    return this.token.value;
  }
}
