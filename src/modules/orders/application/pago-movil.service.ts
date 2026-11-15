import { Injectable, Logger } from '@nestjs/common';
import { fromCents, toCents } from '../../../common/domain/money.js';
import { VENEZUELA_BANKS } from '../../../common/domain/venezuela.js';
import { SettingsService } from '../../settings/application/settings.service.js';
import { ExchangeRate, ExchangeRateGateway } from '../domain/exchange-rate.js';
import { PagoMovilConfig } from '../domain/checkout.js';

/** The BCV changes its rate once a day, so asking more often than this gains nothing. */
const RATE_TTL_MS = 15 * 60 * 1000;
const SYSTEM_ACTOR = 'system';

@Injectable()
export class PagoMovilService {
  private readonly logger = new Logger(PagoMovilService.name);
  private cached: { value: ExchangeRate; fetchedAt: number } | null = null;

  constructor(
    private readonly rates: ExchangeRateGateway,
    private readonly settings: SettingsService,
  ) {}

  /** `null` when the account is incomplete or there is no rate at all: the customer could not be told what to pay. */
  public async config(): Promise<PagoMovilConfig | null> {
    const account = await this.settings.pagoMovilAccount();
    if (!account.bankCode || !account.phone || !account.document) {
      return null;
    }
    const rate = await this.currentRate();
    if (!rate) {
      return null;
    }
    return {
      bankCode: account.bankCode,
      bankName: VENEZUELA_BANKS[account.bankCode] ?? account.bankCode,
      phone: account.phone,
      document: account.document,
      rate: rate.rate,
      rateUpdatedAt: rate.updatedAt.toISOString(),
    };
  }

  public toBolivares(usd: number, rate: number): number {
    return fromCents(Math.round(toCents(usd) * rate));
  }

  private async currentRate(): Promise<ExchangeRate | null> {
    if (this.cached && Date.now() - this.cached.fetchedAt < RATE_TTL_MS) {
      return this.cached.value;
    }
    try {
      const value = await this.rates.fetchUsdRate();
      this.cached = { value, fetchedAt: Date.now() };
      await this.settings.saveRate(value, SYSTEM_ACTOR).catch((error: unknown) => {
        this.logger.warn(`Could not store the rate: ${String(error)}`);
      });
      return value;
    } catch (error) {
      this.logger.warn(`Using the last known rate: ${(error as Error).message}`);
      if (this.cached) {
        // Keep serving it, and try the source again in a while rather than on every request.
        this.cached.fetchedAt = Date.now();
        return this.cached.value;
      }
      const stored = await this.settings.storedRate();
      if (stored) {
        this.cached = { value: stored, fetchedAt: Date.now() };
      }
      return stored;
    }
  }
}
