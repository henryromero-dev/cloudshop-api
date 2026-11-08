import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PaymentGatewayError,
  PaymentNotConfiguredError,
} from '../../../common/errors/domain.errors.js';
import { BinancePayHttpGateway } from './binance-pay-http-gateway.js';

const settings = (values: Record<string, unknown>) =>
  ({ get: (key: string) => values[key] }) as never;
const configured = settings({
  BINANCE_PAY_BASE_URL: 'https://binance.test',
  BINANCE_PAY_API_KEY: 'my-key',
  BINANCE_PAY_API_SECRET: 'my-secret',
});

const reply = (body: unknown, status = 200) =>
  vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

describe('BinancePayHttpGateway', () => {
  it('is disabled, and refuses to call Binance, without credentials', async () => {
    const gateway = new BinancePayHttpGateway(
      settings({ BINANCE_PAY_BASE_URL: 'https://binance.test' }),
    );
    expect(gateway.enabled).toBe(false);
    await expect(gateway.queryOrder('abc')).rejects.toBeInstanceOf(
      PaymentNotConfiguredError,
    );
  });

  it('signs every request with HMAC-SHA512 over timestamp, nonce and body, as Binance requires', async () => {
    const fetchMock = reply({
      status: 'SUCCESS',
      data: { status: 'PAID', currency: 'USDT', orderAmount: '49.99' },
    });
    vi.stubGlobal('fetch', fetchMock);

    await new BinancePayHttpGateway(configured).queryOrder('abc123');

    const [url, init] = fetchMock.mock.calls[0] as [
      string,
      RequestInit & { headers: Record<string, string> },
    ];
    expect(url).toBe('https://binance.test/binancepay/openapi/v2/order/query');
    const { headers } = init;
    expect(headers['BinancePay-Certificate-SN']).toBe('my-key');
    expect(headers['BinancePay-Nonce']).toMatch(/^[a-f0-9]{32}$/);
    const expected = createHmac('sha512', 'my-secret')
      .update(
        `${headers['BinancePay-Timestamp']}\n${headers['BinancePay-Nonce']}\n${init.body as string}\n`,
      )
      .digest('hex')
      .toUpperCase();
    expect(headers['BinancePay-Signature']).toBe(expected);
    expect(JSON.parse(init.body as string)).toEqual({
      merchantTradeNo: 'abc123',
    });
  });

  it('reads the state of an order', async () => {
    const answer = (status: string) =>
      vi.stubGlobal(
        'fetch',
        reply({
          status: 'SUCCESS',
          data: {
            status,
            currency: 'USDT',
            orderAmount: '49.99',
            transactionId: 'T1',
          },
        }),
      );
    const gateway = new BinancePayHttpGateway(configured);

    answer('PAID');
    expect(await gateway.queryOrder('x')).toEqual({
      status: 'paid',
      amount: 49.99,
      currency: 'USDT',
      transactionId: 'T1',
    });
    answer('PENDING');
    expect((await gateway.queryOrder('x')).status).toBe('pending');
    for (const closed of ['CANCELED', 'EXPIRED', 'ERROR', 'SOMETHING_NEW']) {
      answer(closed);
      expect((await gateway.queryOrder('x')).status).toBe('closed');
    }
  });

  it('creates an order with the amount, coin and addresses, and returns the page to pay', async () => {
    const fetchMock = reply({
      status: 'SUCCESS',
      data: { prepayId: 'P1', checkoutUrl: 'https://pay.binance.test/P1' },
    });
    vi.stubGlobal('fetch', fetchMock);

    const checkout = await new BinancePayHttpGateway(configured).createOrder({
      merchantTradeNo: 'abc123',
      amount: 49.99,
      currency: 'USDT',
      description: 'Baddies order',
      returnUrl: 'https://shop.test/checkout/binance?ref=abc123',
      cancelUrl: 'https://shop.test/checkout',
    });

    expect(checkout).toEqual({
      prepayId: 'P1',
      checkoutUrl: 'https://pay.binance.test/P1',
    });
    const body = JSON.parse(
      (fetchMock.mock.calls[0][1] as RequestInit).body as string,
    );
    expect(body).toMatchObject({
      merchantTradeNo: 'abc123',
      orderAmount: 49.99,
      currency: 'USDT',
      returnUrl: 'https://shop.test/checkout/binance?ref=abc123',
    });
    expect(body).not.toHaveProperty('webhookUrl');
  });

  it('turns a rejection or an unreachable Binance into a gateway error', async () => {
    const gateway = new BinancePayHttpGateway(configured);

    vi.stubGlobal(
      'fetch',
      reply(
        { status: 'FAIL', code: '400002', errorMessage: 'bad signature' },
        400,
      ),
    );
    await expect(gateway.queryOrder('x')).rejects.toBeInstanceOf(
      PaymentGatewayError,
    );

    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('network down')),
    );
    await expect(gateway.queryOrder('x')).rejects.toBeInstanceOf(
      PaymentGatewayError,
    );

    vi.stubGlobal('fetch', reply({ status: 'SUCCESS', data: {} }));
    await expect(
      gateway.createOrder({
        merchantTradeNo: 'x',
        amount: 1,
        currency: 'USDT',
        description: 'd',
        returnUrl: 'r',
        cancelUrl: 'c',
      }),
    ).rejects.toBeInstanceOf(PaymentGatewayError);
  });
});
