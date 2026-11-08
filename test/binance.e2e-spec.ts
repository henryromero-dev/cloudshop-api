import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, shipping, uniqueName } from './support/test-app.js';

describe('Binance Pay', () => {
  let ctx: TestContext;
  let admin: string;

  const asAdmin = (req: import('supertest').Test) => req.set('authorization', `Bearer ${admin}`);

  const createVariant = async (stock = 5, price = 40) => {
    const sku = uniqueName('BN').toUpperCase();
    const { body } = await asAdmin(ctx.http().post('/api/admin/products'))
      .send({
        name: `Binance ${sku}`,
        published: true,
        variants: [{ name: `Binance ${sku}`, sku, stock, price, discount: 0, tax: 10, image: 'https://cdn.example.com/img.webp' }],
      })
      .expect(201);
    return { productId: body.id as string, variant: body.variants[0] as { id: string } };
  };

  const stockOf = async (productId: string): Promise<number> =>
    (await asAdmin(ctx.http().get(`/api/admin/products/${productId}`)).expect(200)).body.variants[0].stock;

  const open = (variantId: string, quantity = 1, token?: string) => {
    const request = ctx.http().post('/api/checkout/binance/orders');
    if (token) request.set('authorization', `Bearer ${token}`);
    return request.send({ items: [{ variantId, quantity }], shipping });
  };
  const confirm = (reference: string, token?: string) => {
    const request = ctx.http().post(`/api/checkout/binance/orders/${reference}/confirm`);
    if (token) request.set('authorization', `Bearer ${token}`);
    return request;
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    const login = await ctx.http().post('/api/auth/login').send({ username: 'admin', password: 'admin123' });
    admin = login.body.accessToken;
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('is offered only when Binance Pay is configured', async () => {
    ctx.binance.enabled = false;
    expect((await ctx.http().get('/api/checkout/config').expect(200)).body.binanceEnabled).toBe(false);
    const { variant } = await createVariant();
    expect((await open(variant.id).expect(503)).body.code).toBe('payment_not_configured');

    ctx.binance.enabled = true;
    expect((await ctx.http().get('/api/checkout/config').expect(200)).body.binanceEnabled).toBe(true);
  });

  describe('when configured', () => {
    beforeAll(() => {
      ctx.binance.enabled = true;
    });

    it('opens a Binance order for the amount the server priced, not what the client says', async () => {
      const { variant } = await createVariant(5, 40);
      const response = await open(variant.id, 2).expect(201);

      expect(response.body).toMatchObject({ amount: 88, currency: 'USDT' });
      expect(response.body.reference).toMatch(/^[a-f0-9]{32}$/);
      expect(response.body.checkoutUrl).toContain(response.body.reference);
      const sent = ctx.binance.created.at(-1)!;
      expect(sent).toMatchObject({ merchantTradeNo: response.body.reference, amount: 88, currency: 'USDT' });
      expect(sent.returnUrl).toBe(`http://localhost:4200/checkout/binance?ref=${response.body.reference}`);
      expect(sent.cancelUrl).toBe('http://localhost:4200/checkout');
    });

    it('does not create an order until Binance says it is paid', async () => {
      const { productId, variant } = await createVariant(5, 40);
      const { body } = await open(variant.id, 2).expect(201);

      const early = await confirm(body.reference).expect(422);
      expect(early.body.code).toBe('payment_not_completed');
      expect(await stockOf(productId)).toBe(5);

      ctx.binance.states.set(body.reference, { status: 'closed' });
      expect((await confirm(body.reference).expect(422)).body.code).toBe('payment_not_completed');
    });

    it('creates the paid order once Binance confirms, takes the stock and is idempotent', async () => {
      const { productId, variant } = await createVariant(5, 40);
      const { body } = await open(variant.id, 2).expect(201);
      ctx.binance.pay(body.reference);

      const order = await confirm(body.reference).expect(200);
      expect(order.body).toMatchObject({
        status: 'paid',
        total: 88,
        payment: { method: 'binance', transactionId: `BTX-${body.reference}`, contactChannel: null },
        stockReserved: true,
      });
      expect(await stockOf(productId)).toBe(3);

      const again = await confirm(body.reference).expect(200);
      expect(again.body.id).toBe(order.body.id);
      expect(await stockOf(productId)).toBe(3);

      await asAdmin(ctx.http().get(`/api/admin/orders/${order.body.id}/pdf`)).expect(200);
    });

    it('refuses a payment whose amount or coin is not what was asked', async () => {
      const { productId, variant } = await createVariant(5, 40);
      const cheap = (await open(variant.id).expect(201)).body;
      ctx.binance.pay(cheap.reference, { amount: 1 });
      expect((await confirm(cheap.reference).expect(409)).body.code).toBe('amount_mismatch');

      const wrongCoin = (await open(variant.id).expect(201)).body;
      ctx.binance.pay(wrongCoin.reference, { currency: 'BNB' });
      expect((await confirm(wrongCoin.reference).expect(409)).body.code).toBe('amount_mismatch');
      expect(await stockOf(productId)).toBe(5);
    });

    it('keeps a signed-in buyer\'s payment private and links the order to them', async () => {
      const username = uniqueName('binbuyer');
      const { body: registered } = await ctx
        .http()
        .post('/api/auth/register')
        .send({ username, password: 'secret-pass-1', email: `${username}@example.com` })
        .expect(201);
      const { variant } = await createVariant();
      const { body } = await open(variant.id, 1, registered.accessToken).expect(201);
      ctx.binance.pay(body.reference);

      await confirm(body.reference).expect(404);
      const order = await confirm(body.reference, registered.accessToken).expect(200);
      expect(order.body.userId).toBe(registered.user.id);
    });

    it('does not mix up payment providers or unknown references', async () => {
      await confirm('f'.repeat(32)).expect(404);
      await confirm('not-a-reference').expect(404);

      const { variant } = await createVariant();
      const paypal = await ctx
        .http()
        .post('/api/checkout/paypal/orders')
        .send({ items: [{ variantId: variant.id, quantity: 1 }], shipping })
        .expect(201);
      await confirm(paypal.body.providerOrderId).expect(404);

      const binance = (await open(variant.id).expect(201)).body;
      await ctx.http().post(`/api/checkout/paypal/orders/${binance.reference}/capture`).expect(404);
    });

    it('creates the order from Binance\'s notification too, ignoring what it claims', async () => {
      const { productId, variant } = await createVariant(5, 40);
      const { body } = await open(variant.id, 1).expect(201);

      // A notification for an order that is not paid does nothing, whatever the payload says.
      const lie = { bizType: 'PAY', bizStatus: 'PAY_SUCCESS', data: JSON.stringify({ merchantTradeNo: body.reference }) };
      expect((await ctx.http().post('/api/checkout/binance/webhook').send(lie).expect(200)).body).toEqual({
        returnCode: 'SUCCESS',
        returnMessage: null,
      });
      expect(await stockOf(productId)).toBe(5);

      ctx.binance.pay(body.reference);
      await ctx.http().post('/api/checkout/binance/webhook').send(lie).expect(200);
      expect(await stockOf(productId)).toBe(4);

      // Garbage never breaks it.
      await ctx.http().post('/api/checkout/binance/webhook').send({ data: 'not json' }).expect(200);
      await ctx.http().post('/api/checkout/binance/webhook').send({}).expect(200);
    });
  });
});
