import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, shipping, uniqueName } from './support/test-app.js';

describe('Under construction mode', () => {
  let ctx: TestContext;
  let admin: string;

  const asAdmin = (req: import('supertest').Test) => req.set('authorization', `Bearer ${admin}`);
  const save = (body: object) => asAdmin(ctx.http().put('/api/admin/content/maintenance')).send(body);

  beforeAll(async () => {
    ctx = await createTestApp();
    const login = await ctx.http().post('/api/auth/login').send({ username: 'admin', password: 'admin123' });
    admin = login.body.accessToken;
  });
  afterEach(async () => {
    await save({ enabled: false }).expect(200);
    ctx.binance.enabled = false;
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('is off by default and anyone can read it, because the storefront needs it before drawing', async () => {
    const { body } = await ctx.http().get('/api/content/maintenance').expect(200);
    expect(body).toEqual({ enabled: false });
  });

  it('can only be changed by an admin', async () => {
    await ctx.http().put('/api/admin/content/maintenance').send({ enabled: true }).expect(401);

    const username = uniqueName('shopper');
    const { body } = await ctx.http().post('/api/auth/register').send({ username, password: 'secret-pass-1' });
    await ctx
      .http()
      .put('/api/admin/content/maintenance')
      .set('authorization', `Bearer ${body.accessToken}`)
      .send({ enabled: true })
      .expect(403);

    expect((await ctx.http().get('/api/content/maintenance').expect(200)).body).toEqual({ enabled: false });
  });

  it('turns on and off, and the public read follows', async () => {
    expect((await save({ enabled: true }).expect(200)).body).toEqual({ enabled: true });
    expect((await ctx.http().get('/api/content/maintenance').expect(200)).body).toEqual({ enabled: true });

    // Saving the same value again changes nothing.
    expect((await save({ enabled: true }).expect(200)).body).toEqual({ enabled: true });

    expect((await save({ enabled: false }).expect(200)).body).toEqual({ enabled: false });
    expect((await ctx.http().get('/api/content/maintenance').expect(200)).body).toEqual({ enabled: false });
  });

  it('only accepts a real boolean', async () => {
    for (const enabled of ['true', 1, 'yes', null, undefined]) {
      await save({ enabled }).expect(400);
    }
    await save({}).expect(400);
    await save({ enabled: true, extra: 1 }).expect(400);
  });

  it('does not close the API: the catalog and the back office keep working while it is on', async () => {
    await save({ enabled: true }).expect(200);

    await ctx.http().get('/api/products').expect(200);
    await asAdmin(ctx.http().get('/api/admin/settings')).expect(200);
  });

  describe('purchases while it is on', () => {
    const createVariant = async (): Promise<string> => {
      const sku = uniqueName('MT').toUpperCase();
      const { body } = await asAdmin(ctx.http().post('/api/admin/products'))
        .send({
          name: `Closed ${sku}`,
          published: true,
          variants: [{ name: `Closed ${sku}`, sku, stock: 50, price: 30, discount: 0, tax: 0, image: 'https://cdn.example.com/img.webp' }],
        })
        .expect(201);
      return body.variants[0].id;
    };

    const asUser = (request: import('supertest').Test, token?: string) => (token ? request.set('authorization', `Bearer ${token}`) : request);
    const items = (variantId: string) => [{ variantId, quantity: 1 }];
    const contactOrder = (variantId: string, token?: string) =>
      asUser(ctx.http().post('/api/checkout/orders'), token).send({ items: items(variantId), shipping, contactChannel: 'email' });
    const paypalPayment = (variantId: string, token?: string) =>
      asUser(ctx.http().post('/api/checkout/paypal/orders'), token).send({ items: items(variantId), shipping });
    const binancePayment = (variantId: string, token?: string) =>
      asUser(ctx.http().post('/api/checkout/binance/orders'), token).send({ items: items(variantId), shipping });

    const customerToken = async (): Promise<string> => {
      const username = uniqueName('buyer');
      const { body } = await ctx.http().post('/api/auth/register').send({ username, password: 'secret-pass-1', email: `${username}@example.com` });
      return body.accessToken as string;
    };

    it('refuses to start a purchase by any payment method, for visitors and for signed-in customers', async () => {
      const variantId = await createVariant();
      ctx.binance.enabled = true;
      await save({ enabled: true }).expect(200);
      const token = await customerToken();

      for (const who of [undefined, token]) {
        for (const start of [contactOrder, paypalPayment, binancePayment]) {
          const response = await start(variantId, who).expect(503);
          expect(response.body.code).toBe('store_closed');
        }
      }
    });

    it('does not even open a payment with PayPal or Binance, so nothing is left half done', async () => {
      const variantId = await createVariant();
      ctx.binance.enabled = true;
      const paypalBefore = ctx.gateway.created.length;
      const binanceBefore = ctx.binance.created.length;
      await save({ enabled: true }).expect(200);

      await paypalPayment(variantId).expect(503);
      await binancePayment(variantId).expect(503);

      expect(ctx.gateway.created).toHaveLength(paypalBefore);
      expect(ctx.binance.created).toHaveLength(binanceBefore);
    });

    it('lets an admin buy, to try the checkout before opening', async () => {
      const variantId = await createVariant();
      await save({ enabled: true }).expect(200);

      const placed = await contactOrder(variantId, admin).expect(201);

      expect(placed.body.number).toEqual(expect.any(String));
    });

    it('lets a payment that was already underway finish, because the customer has already approved or paid it', async () => {
      const variantId = await createVariant();
      ctx.binance.enabled = true;
      const paypal = await paypalPayment(variantId).expect(201);
      const binance = await binancePayment(variantId).expect(201);

      await save({ enabled: true }).expect(200);

      const captured = await ctx.http().post(`/api/checkout/paypal/orders/${paypal.body.providerOrderId}/capture`).expect(200);
      expect(captured.body.status).toBe('paid');

      ctx.binance.pay(binance.body.reference);
      const confirmed = await ctx.http().post(`/api/checkout/binance/orders/${binance.body.reference}/confirm`).expect(200);
      expect(confirmed.body.status).toBe('paid');
    });

    it('keeps pricing, the checkout settings and reading an order open, because none of them is a purchase', async () => {
      const variantId = await createVariant();
      const placed = await contactOrder(variantId).expect(201);
      await save({ enabled: true }).expect(200);

      await ctx.http().post('/api/checkout/quote').send({ items: items(variantId) }).expect(200);
      await ctx.http().get('/api/checkout/config').expect(200);
      await ctx.http().get(`/api/checkout/orders/${placed.body.id}`).expect(200);
    });

    it('does not stop an admin from creating an order by hand in the back office', async () => {
      const variantId = await createVariant();
      const { body: customers } = await asAdmin(ctx.http().get('/api/admin/customers?pageSize=1')).expect(200);
      await save({ enabled: true }).expect(200);

      await asAdmin(ctx.http().post('/api/admin/orders'))
        .send({ customerId: customers.items[0].id, status: 'pending', items: [{ variantId, quantity: 1, discount: 0, tax: 0 }] })
        .expect(201);
    });

    it('takes orders again as soon as the mode is turned off', async () => {
      const variantId = await createVariant();
      await save({ enabled: true }).expect(200);
      await contactOrder(variantId).expect(503);

      await save({ enabled: false }).expect(200);

      await contactOrder(variantId).expect(201);
    });
  });
});
