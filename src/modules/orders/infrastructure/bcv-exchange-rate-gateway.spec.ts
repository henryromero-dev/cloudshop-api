import { afterEach, describe, expect, it, vi } from 'vitest';
import { PaymentGatewayError } from '../../../common/errors/domain.errors.js';
import { BcvExchangeRateGateway } from './bcv-exchange-rate-gateway.js';

const config = { get: () => 'https://rates.test/api' } as never;

const reply = (body: unknown, status = 200) =>
  vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

describe('BcvExchangeRateGateway', () => {
  it('reads the dollar rate and when the source updated it', async () => {
    const fetchMock = reply({ rates: { eur: 999.7, usd: 893.2173 }, updatedAt: 1793824044591 });
    vi.stubGlobal('fetch', fetchMock);

    const rate = await new BcvExchangeRateGateway(config).fetchUsdRate();

    expect(rate).toEqual({ rate: 893.2173, updatedAt: new Date(1793824044591) });
    expect(fetchMock.mock.calls[0][0]).toBe('https://rates.test/api');
  });

  it.each([
    ['a failing source', reply({}, 503)],
    ['a body without the dollar rate', reply({ rates: { eur: 1000 } })],
    ['a rate that is not a number', reply({ rates: { usd: 'N/A' } })],
    ['a rate of zero', reply({ rates: { usd: 0 } })],
    ['an absurd rate', reply({ rates: { usd: 90_000_000 } })],
    ['a body that is not JSON', vi.fn().mockResolvedValue(new Response('<html>', { status: 200 }))],
    ['an unreachable source', vi.fn().mockRejectedValue(new Error('offline'))],
  ])('fails with a gateway error on %s, instead of charging a made-up amount', async (_name, fetchMock) => {
    vi.stubGlobal('fetch', fetchMock);
    await expect(new BcvExchangeRateGateway(config).fetchUsdRate()).rejects.toBeInstanceOf(PaymentGatewayError);
  });
});
