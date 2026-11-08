import { createHmac, randomBytes } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  PaymentGatewayError,
  PaymentNotConfiguredError,
} from '../../../common/errors/domain.errors.js';
import type { Env } from '../../../config/env.js';
import {
  BinanceCheckout,
  BinanceOrderRequest,
  BinanceOrderState,
  BinancePayGateway,
} from '../domain/binance-pay-gateway.js';

const REQUEST_TIMEOUT_MS = 15_000;
const ORDER_LIFETIME_MS = 60 * 60 * 1000;

interface BinanceResponse<T> {
  status?: string;
  code?: string;
  errorMessage?: string;
  data?: T;
}

interface CreatedData {
  prepayId: string;
  checkoutUrl: string;
}

interface QueriedData {
  status?: string;
  currency?: string;
  orderAmount?: string | number;
  totalFee?: string | number;
  transactionId?: string;
  prepayId?: string;
}

const STATES: Record<string, BinanceOrderState['status']> = {
  INITIAL: 'pending',
  PENDING: 'pending',
  PAID: 'paid',
  CANCELED: 'closed',
  CANCELLED: 'closed',
  EXPIRED: 'closed',
  ERROR: 'closed',
};

/**
 * Binance Pay merchant API (v2) over plain `fetch`. Every request is signed with HMAC-SHA512 over
 * `timestamp \n nonce \n body \n` using the API secret, as Binance requires.
 * Without credentials every call fails with `PaymentNotConfiguredError` (503).
 */
@Injectable()
export class BinancePayHttpGateway extends BinancePayGateway {
  private readonly logger = new Logger(BinancePayHttpGateway.name);
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly apiSecret?: string;
  public readonly enabled: boolean;

  constructor(config: ConfigService<Env, true>) {
    super();
    this.baseUrl = config.get('BINANCE_PAY_BASE_URL', { infer: true });
    this.apiKey = config.get('BINANCE_PAY_API_KEY', { infer: true });
    this.apiSecret = config.get('BINANCE_PAY_API_SECRET', { infer: true });
    this.enabled = Boolean(this.apiKey && this.apiSecret);
  }

  public async createOrder(
    request: BinanceOrderRequest,
  ): Promise<BinanceCheckout> {
    const data = await this.call<CreatedData>('/binancepay/openapi/v2/order', {
      env: { terminalType: 'WEB' },
      merchantTradeNo: request.merchantTradeNo,
      orderAmount: request.amount,
      currency: request.currency,
      orderExpireTime: Date.now() + ORDER_LIFETIME_MS,
      goods: {
        goodsType: '01',
        goodsCategory: 'Z000',
        referenceGoodsId: request.merchantTradeNo,
        goodsName: request.description,
      },
      returnUrl: request.returnUrl,
      cancelUrl: request.cancelUrl,
      ...(request.webhookUrl ? { webhookUrl: request.webhookUrl } : {}),
    });
    if (!data?.checkoutUrl || !data.prepayId) {
      throw new PaymentGatewayError(
        'Binance Pay did not return a checkout page',
      );
    }
    return { prepayId: data.prepayId, checkoutUrl: data.checkoutUrl };
  }

  public async queryOrder(merchantTradeNo: string): Promise<BinanceOrderState> {
    const data = await this.call<QueriedData>(
      '/binancepay/openapi/v2/order/query',
      { merchantTradeNo },
    );
    const amount = Number(data?.orderAmount ?? data?.totalFee);
    return {
      status: STATES[String(data?.status).toUpperCase()] ?? 'closed',
      amount: Number.isFinite(amount) ? amount : 0,
      currency: data?.currency ?? '',
      transactionId: data?.transactionId ?? data?.prepayId ?? null,
    };
  }

  private async call<T>(path: string, body: object): Promise<T | undefined> {
    if (!this.apiKey || !this.apiSecret) {
      throw new PaymentNotConfiguredError();
    }
    const payload = JSON.stringify(body);
    const timestamp = String(Date.now());
    const nonce = randomBytes(16).toString('hex');
    const signature = createHmac('sha512', this.apiSecret)
      .update(`${timestamp}\n${nonce}\n${payload}\n`)
      .digest('hex')
      .toUpperCase();

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'BinancePay-Timestamp': timestamp,
          'BinancePay-Nonce': nonce,
          'BinancePay-Certificate-SN': this.apiKey,
          'BinancePay-Signature': signature,
        },
        body: payload,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new PaymentGatewayError('Could not reach Binance Pay');
    }

    const json = (await response
      .json()
      .catch(() => null)) as BinanceResponse<T> | null;
    if (!response.ok || json?.status !== 'SUCCESS') {
      this.logger.error(
        `Binance Pay ${path} failed: ${response.status} ${json?.code ?? ''} ${json?.errorMessage ?? ''}`,
      );
      throw new PaymentGatewayError('Binance Pay rejected the request');
    }
    return json.data;
  }
}
