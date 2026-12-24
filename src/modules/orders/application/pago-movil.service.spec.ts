import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentGatewayError } from '../../../common/errors/domain.errors.js';
import { SettingKey, SettingsRepository } from '../../settings/domain/settings.js';
import { SettingsService } from '../../settings/application/settings.service.js';
import { ExchangeRate, ExchangeRateGateway } from '../domain/exchange-rate.js';
import { PagoMovilService } from './pago-movil.service.js';

class InMemorySettings extends SettingsRepository {
  public readonly values = new Map<string, string>();
  public async findAll() {
    return new Map(this.values);
  }
  public async upsert(key: SettingKey, value: string) {
    this.values.set(key, value);
  }
  public async remove(key: SettingKey) {
    this.values.delete(key);
  }
}

class FakeRates extends ExchangeRateGateway {
  public result: ExchangeRate | Error = { rate: 100, updatedAt: new Date('2026-11-13T12:00:00Z') };
  public calls = 0;
  public async fetchUsdRate(): Promise<ExchangeRate> {
    this.calls += 1;
    if (this.result instanceof Error) throw this.result;
    return this.result;
  }
}

const account = { bankCode: '0105', phone: '04141234567', document: 'V12345678' };

describe('PagoMovilService', () => {
  let store: InMemorySettings;
  let settings: SettingsService;
  let rates: FakeRates;
  let service: PagoMovilService;

  beforeEach(() => {
    vi.useRealTimers();
    store = new InMemorySettings();
    settings = new SettingsService(store, { rates: [], overCost: 5.99, freeFromEnabled: true, freeFrom: 75 });
    rates = new FakeRates();
    service = new PagoMovilService(rates, settings);
  });

  it('is not offered while the account is incomplete, and does not even ask for the rate', async () => {
    expect(await service.config()).toBeNull();
    await settings.updatePagoMovilAccount({ ...account, phone: null }, 'admin');
    expect(await service.config()).toBeNull();
    expect(rates.calls).toBe(0);
  });

  it('publishes the account with the bank name and the rate', async () => {
    await settings.updatePagoMovilAccount(account, 'admin');
    expect(await service.config()).toEqual({
      ...account,
      bankName: 'Mercantil',
      rate: 100,
      rateUpdatedAt: '2026-11-13T12:00:00.000Z',
    });
  });

  it('asks the source once for a while, not on every request', async () => {
    await settings.updatePagoMovilAccount(account, 'admin');
    await service.config();
    await service.config();
    await service.config();
    expect(rates.calls).toBe(1);
  });

  it('asks again after the cache expires', async () => {
    vi.useFakeTimers();
    await settings.updatePagoMovilAccount(account, 'admin');
    await service.config();
    vi.advanceTimersByTime(16 * 60 * 1000);
    rates.result = { rate: 120, updatedAt: new Date('2026-11-14T12:00:00Z') };
    expect((await service.config())?.rate).toBe(120);
    expect(rates.calls).toBe(2);
  });

  it('keeps the last rate when the source fails after the cache expires', async () => {
    vi.useFakeTimers();
    await settings.updatePagoMovilAccount(account, 'admin');
    await service.config();
    vi.advanceTimersByTime(16 * 60 * 1000);
    rates.result = new PaymentGatewayError('down');
    expect((await service.config())?.rate).toBe(100);
  });

  it('falls back to the stored rate after a restart while the source is down', async () => {
    await settings.updatePagoMovilAccount(account, 'admin');
    await service.config();

    const restarted = new PagoMovilService(
      Object.assign(new FakeRates(), { result: new PaymentGatewayError('down') }),
      settings,
    );
    expect((await restarted.config())?.rate).toBe(100);
  });

  it('is not offered when there is no rate at all, rather than guessing one', async () => {
    await settings.updatePagoMovilAccount(account, 'admin');
    rates.result = new PaymentGatewayError('down');
    expect(await service.config()).toBeNull();
  });

  it('converts dollars to bolívares rounded to the cent', () => {
    expect(service.toBolivares(88, 100)).toBe(8800);
    expect(service.toBolivares(10.5, 893.2173)).toBe(9378.78);
    expect(service.toBolivares(0.01, 893.2173)).toBe(8.93);
  });
});
