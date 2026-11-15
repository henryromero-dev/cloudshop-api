import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, shipping, uniqueName } from './support/test-app.js';

describe('Pago Móvil', () => {
  let ctx: TestContext;
  let admin: string;

  const asAdmin = (req: import('supertest').Test) => req.set('authorization', `Bearer ${admin}`);

  const account = { bankCode: '0105', phone: '04141234567', document: 'V12345678' };
  const saveAccount = (body: Record<string, string | null>) =>
    asAdmin(ctx.http().put('/api/admin/settings/pago-movil')).send(body);

  const createVariant = async (stock = 5, price = 40) => {
    const sku = uniqueName('PM').toUpperCase();
    const { body } = await asAdmin(ctx.http().post('/api/admin/products'))
      .send({
        name: `PagoMovil ${sku}`,
        published: true,
        variants: [{ name: `PagoMovil ${sku}`, sku, stock, price, discount: 0, tax: 10, image: 'https://cdn.example.com/img.webp' }],
      })
      .expect(201);
    return { productId: body.id as string, variant: body.variants[0] as { id: string } };
  };

  const stockOf = async (productId: string): Promise<number> =>
    (await asAdmin(ctx.http().get(`/api/admin/products/${productId}`)).expect(200)).body.variants[0].stock;

  let referenceCounter = 100000;
  const place = (variantId: string, extra: Record<string, unknown> = {}, quantity = 1) =>
    ctx
      .http()
      .post('/api/checkout/pago-movil/orders')
      .send({
        items: [{ variantId, quantity }],
        shipping,
        reference: String((referenceCounter += 1)),
        bankCode: '0134',
        phone: '04241112233',
        ...extra,
      });

  beforeAll(async () => {
    ctx = await createTestApp();
    const login = await ctx.http().post('/api/auth/login').send({ username: 'admin', password: 'admin123' });
    admin = login.body.accessToken;
  });
  afterAll(async () => {
    // Leave the shared test database as other suites expect it: Pago Móvil not set up.
    await saveAccount({ bankCode: null, phone: null, document: null });
    await ctx.app.close();
  });

  it('is not offered until the store account is complete', async () => {
    await saveAccount({ bankCode: null, phone: null, document: null }).expect(200);
    expect((await ctx.http().get('/api/checkout/config').expect(200)).body.pagoMovil).toBeNull();

    await saveAccount({ ...account, document: null }).expect(200);
    expect((await ctx.http().get('/api/checkout/config').expect(200)).body.pagoMovil).toBeNull();

    const { variant } = await createVariant();
    expect((await place(variant.id).expect(503)).body.code).toBe('payment_not_configured');
  });

  it('publishes the account and the bolívar rate once set up', async () => {
    ctx.rates.rate = 100;
    await saveAccount(account).expect(200);
    const { body } = await ctx.http().get('/api/checkout/config').expect(200);
    expect(body.pagoMovil).toEqual({
      ...account,
      bankName: 'Mercantil',
      rate: 100,
      rateUpdatedAt: '2026-11-13T12:00:00.000Z',
    });
  });

  it('rejects an invalid account', async () => {
    await saveAccount({ ...account, bankCode: '9999' }).expect(400);
    await saveAccount({ ...account, phone: '12345' }).expect(400);
    await saveAccount({ ...account, document: 'not-an-id' }).expect(400);
  });

  it('requires an admin to read or change the account', async () => {
    await ctx.http().get('/api/admin/settings/pago-movil').expect(401);
    await ctx.http().put('/api/admin/settings/pago-movil').send(account).expect(401);

    const username = uniqueName('pm');
    const { body } = await ctx
      .http()
      .post('/api/auth/register')
      .send({ username, password: 'secret-pass-1', email: `${username}@example.com` })
      .expect(201);
    const customer = `Bearer ${body.accessToken}`;
    await ctx.http().get('/api/admin/settings/pago-movil').set('authorization', customer).expect(403);
    await ctx.http().put('/api/admin/settings/pago-movil').set('authorization', customer).send(account).expect(403);
  });

  describe('when set up', () => {
    beforeAll(async () => {
      ctx.rates.rate = 100;
      await saveAccount(account).expect(200);
    });

    it('saves a pending order with the bolívar amount the server priced, and leaves the stock alone', async () => {
      const { productId, variant } = await createVariant(5, 40);
      const response = await place(variant.id, { reference: '555001' }, 2).expect(201);

      // 2 x 40 + 10% tax = 88 USD, at 100 Bs per dollar.
      expect(response.body).toMatchObject({
        status: 'pending',
        total: 88,
        payment: {
          method: 'pago_movil',
          transactionId: '0134-555001',
          pagoMovil: { amountVes: 8800, rate: 100, bankCode: '0134', phone: '04241112233' },
        },
      });
      expect(await stockOf(productId)).toBe(5);
    });

    it('does not trust anything about the price from the client', async () => {
      const { variant } = await createVariant(5, 40);
      const response = await place(variant.id, { amountVes: 1, total: 1, rate: 1 }).expect(400);
      expect(response.body.message.join(' ')).toMatch(/amountVes|total|rate/);
    });

    it('fixes the amount at the rate of the moment, even if the rate moves later', async () => {
      const { variant } = await createVariant(5, 40);
      const { body } = await place(variant.id).expect(201);
      expect(body.payment.pagoMovil.rate).toBe(100);

      ctx.rates.rate = 250;
      const fetched = await asAdmin(ctx.http().get(`/api/admin/orders/${body.id}`)).expect(200);
      // 44 USD plus 5.99 shipping, at the rate of when it was placed.
      expect(fetched.body.payment.pagoMovil).toMatchObject({ amountVes: 4999, rate: 100 });
      ctx.rates.rate = 100;
    });

    it('rejects a reference that was already registered for the same bank, but not for another bank', async () => {
      const { variant } = await createVariant(5, 40);
      await place(variant.id, { reference: '777001', bankCode: '0134' }).expect(201);

      const duplicate = await place(variant.id, { reference: '777001', bankCode: '0134' }).expect(409);
      expect(duplicate.body.code).toBe('duplicate_value');

      await place(variant.id, { reference: '777001', bankCode: '0102' }).expect(201);
    });

    it('validates the reference, the bank and the phone', async () => {
      const { variant } = await createVariant(5, 40);
      await place(variant.id, { reference: '12' }).expect(400);
      await place(variant.id, { reference: 'ABC123' }).expect(400);
      await place(variant.id, { bankCode: '9999' }).expect(400);
      await place(variant.id, { phone: '+58 414 1234567' }).expect(400);
    });

    it('hides the payer phone from someone who only holds the link of a guest order', async () => {
      const { variant } = await createVariant(5, 40);
      const { body } = await place(variant.id).expect(201);

      const asGuest = await ctx.http().get(`/api/checkout/orders/${body.id}`).expect(200);
      expect(asGuest.body.payment.pagoMovil).toMatchObject({ amountVes: 4999, phone: '' });
      expect(asGuest.body.payment.transactionId).toBeNull();
    });

    it('keeps working with the last known rate when the rate source goes down', async () => {
      ctx.rates.failure = new Error('source down');
      try {
        const { variant } = await createVariant(5, 40);
        await place(variant.id).expect(201);
        expect((await ctx.http().get('/api/checkout/config').expect(200)).body.pagoMovil).not.toBeNull();
      } finally {
        ctx.rates.failure = null;
      }
    });
  });
});
