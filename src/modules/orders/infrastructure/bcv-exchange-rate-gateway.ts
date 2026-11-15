import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { PaymentGatewayError } from '../../../common/errors/domain.errors.js';
import type { Env } from '../../../config/env.js';
import { ExchangeRate, ExchangeRateGateway } from '../domain/exchange-rate.js';

const REQUEST_TIMEOUT_MS = 8_000;

/** A rate outside this range means a broken source, and a wrong rate would charge customers the wrong amount. */
const MIN_RATE = 1;
const MAX_RATE = 1_000_000;

const ratesResponse = z.object({
  rates: z.object({ usd: z.number().min(MIN_RATE).max(MAX_RATE) }),
  updatedAt: z.number().optional(),
});

@Injectable()
export class BcvExchangeRateGateway extends ExchangeRateGateway {
  private readonly logger = new Logger(BcvExchangeRateGateway.name);
  private readonly url: string;

  constructor(config: ConfigService<Env, true>) {
    super();
    this.url = config.get('BCV_RATES_URL', { infer: true });
  }

  public async fetchUsdRate(): Promise<ExchangeRate> {
    let response: Response;
    try {
      response = await fetch(this.url, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(`Rate request failed: ${String(error)}`);
      throw new PaymentGatewayError('Could not reach the exchange rate source');
    }
    if (!response.ok) {
      this.logger.warn(`Rate request -> ${response.status}`);
      throw new PaymentGatewayError('The exchange rate source failed');
    }
    const parsed = ratesResponse.safeParse(
      await response.json().catch(() => null),
    );
    if (!parsed.success) {
      this.logger.warn('The exchange rate source answered an unusable rate');
      throw new PaymentGatewayError(
        'The exchange rate source answered an unusable rate',
      );
    }
    return {
      rate: parsed.data.rates.usd,
      updatedAt: new Date(parsed.data.updatedAt ?? Date.now()),
    };
  }
}
