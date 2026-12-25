import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, shipping, uniqueName } from './support/test-app.js';

interface ApiVariant {
  id: string;
  stock: number;
  price: number;
  tax: number;
  discount: number;
}

describe('Commerce', () => {
  let ctx: TestContext;
  let admin: string;

  const asAdmin = (req: import('supertest').Test) => req.set('authorization', `Bearer ${admin}`);

  const register = async () => {
    const username = uniqueName('buyer');
    const { body } = await ctx.http().post('/api/auth/register').send({ username, password: 'secret-pass-1', email: `${username}@example.com` });
    return { token: body.accessToken as string, user: body.user as { id: string; email: string } };
  };

  /** A fresh variant with controlled stock, so tests never depend on each other's leftovers. */
  const createVariant = async (stock: number, price = 40): Promise<ApiVariant> => {
    const sku = uniqueName('CK').toUpperCase();
    const { body } = await asAdmin(ctx.http().post('/api/admin/products'))
      .send({
        name: `Checkout ${sku}`,
        published: true,
        variants: [{ name: `Checkout ${sku}`, sku, stock, price, discount: 0, tax: 10, image: 'https://cdn.example.com/img.webp' }],
      })
      .expect(201);
    return body.variants[0];
  };

  const stockOf = async (variantId: string): Promise<number> => {
    const options = await asAdmin(ctx.http().get('/api/admin/products?pageSize=100')).expect(200);
    const total = options.body.total as number;
    for (let page = 1; page <= Math.ceil(total / 100); page += 1) {
      const { body } = await asAdmin(ctx.http().get(`/api/admin/products?pageSize=100&page=${page}`));
      for (const product of body.items) {
        const found = product.variants.find((variant: ApiVariant) => variant.id === variantId);
        if (found) return found.stock;
      }
    }
    throw new Error('variant not found');
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    const login = await ctx.http().post('/api/auth/login').send({ username: 'admin', password: 'admin123' });
    admin = login.body.accessToken;
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  describe('config', () => {
    it('publishes the shipping rules and hides PayPal until it is configured', async () => {
      const { body } = await ctx.http().get('/api/checkout/config').expect(200);
      expect(body).toEqual({
        currency: 'USD',
        freeShippingThreshold: 75,
        paypalClientId: null,
        binanceEnabled: false,
        pagoMovil: null,
      });
    });
  });

  describe('quote', () => {
    it('prices the cart server-side with shipping rules', async () => {
      const cheap = await createVariant(10, 10);
      const expensive = await createVariant(10, 100);

      const small = await ctx.http().post('/api/checkout/quote').send({ items: [{ variantId: cheap.id, quantity: 2 }] }).expect(200);
      expect(small.body).toMatchObject({ itemTotal: 22, shippingCost: 5.99, total: 27.99, currency: 'USD' });

      const large = await ctx.http().post('/api/checkout/quote').send({ items: [{ variantId: expensive.id, quantity: 1 }] }).expect(200);
      expect(large.body).toMatchObject({ itemTotal: 110, shippingCost: 0, total: 110 });
    });

    it('merges duplicate lines and rejects unavailable or oversold items', async () => {
      const variant = await createVariant(3, 10);
      const merged = await ctx
        .http()
        .post('/api/checkout/quote')
        .send({ items: [{ variantId: variant.id, quantity: 1 }, { variantId: variant.id, quantity: 2 }] })
        .expect(200);
      expect(merged.body.lines).toHaveLength(1);
      expect(merged.body.lines[0].quantity).toBe(3);

      const oversold = await ctx.http().post('/api/checkout/quote').send({ items: [{ variantId: variant.id, quantity: 4 }] });
      expect(oversold.status).toBe(409);
      expect(oversold.body.code).toBe('insufficient_stock');

      const unknown = await ctx
        .http()
        .post('/api/checkout/quote')
        .send({ items: [{ variantId: '6f1c7c7e-1b5c-4f7a-9d1e-0a8d0c4f9a11', quantity: 1 }] });
      expect(unknown.status).toBe(422);
      expect(unknown.body.code).toBe('unknown_variant');
    });
  });

  describe('contact to pay', () => {
    it('places a pending order for a guest without taking stock, and reuses the customer by email', async () => {
      const variant = await createVariant(5, 40);
      const guestShipping = { ...shipping, email: `${uniqueName('guest')}@example.com` };

      const first = await ctx
        .http()
        .post('/api/checkout/orders')
        .send({ items: [{ variantId: variant.id, quantity: 2 }], shipping: guestShipping, contactChannel: 'whatsapp' })
        .expect(201);

      expect(first.body).toMatchObject({
        status: 'pending',
        userId: null,
        subtotal: 88,
        total: 88,
        payment: { method: 'contact', contactChannel: 'whatsapp', transactionId: null },
        shipping: { cost: 0, details: { email: guestShipping.email } },
      });
      expect(first.body.number).toMatch(/^BD-\d+$/);
      expect(first.body.items[0]).toMatchObject({ quantity: 2, price: 44, total: 88 });
      // Nothing is paid yet: the units are only taken when the store takes the order in the back office.
      expect(await stockOf(variant.id)).toBe(5);

      const second = await ctx
        .http()
        .post('/api/checkout/orders')
        .send({ items: [{ variantId: variant.id, quantity: 1 }], shipping: guestShipping, contactChannel: 'email' })
        .expect(201);
      expect(second.body.customerId).toBe(first.body.customerId);

      await ctx.http().get(`/api/checkout/orders/${first.body.id}`).expect(200);
    });

    it('refuses more units than exist, and links orders to signed-in users', async () => {
      const variant = await createVariant(1, 40);
      const buyer = await register();
      const items = [{ variantId: variant.id, quantity: 1 }];

      const placed = await ctx
        .http()
        .post('/api/checkout/orders')
        .set('authorization', `Bearer ${buyer.token}`)
        .send({ items, shipping: { ...shipping, email: buyer.user.email }, contactChannel: 'email' })
        .expect(201);
      expect(placed.body.userId).toBe(buyer.user.id);

      const rejected = await ctx
        .http()
        .post('/api/checkout/orders')
        .send({
          items: [{ variantId: variant.id, quantity: 2 }],
          shipping: { ...shipping, email: `${uniqueName('late')}@example.com` },
          contactChannel: 'email',
        });
      expect(rejected.status).toBe(409);
      expect(await stockOf(variant.id)).toBe(1);

      const mine = await ctx.http().get('/api/orders/mine').set('authorization', `Bearer ${buyer.token}`).expect(200);
      expect(mine.body.map((order: { id: string }) => order.id)).toEqual([placed.body.id]);
      await ctx.http().get('/api/orders/mine').expect(401);
    });

    it('keeps the confirmation of a signed-in customer private', async () => {
      const variant = await createVariant(2, 40);
      const owner = await register();
      const stranger = await register();
      const placed = await ctx
        .http()
        .post('/api/checkout/orders')
        .set('authorization', `Bearer ${owner.token}`)
        .send({ items: [{ variantId: variant.id, quantity: 1 }], shipping, contactChannel: 'phone' })
        .expect(201);

      await ctx.http().get(`/api/checkout/orders/${placed.body.id}`).expect(404);
      await ctx.http().get(`/api/checkout/orders/${placed.body.id}`).set('authorization', `Bearer ${stranger.token}`).expect(404);
      await ctx.http().get(`/api/checkout/orders/${placed.body.id}`).set('authorization', `Bearer ${owner.token}`).expect(200);
      await asAdmin(ctx.http().get(`/api/checkout/orders/${placed.body.id}`)).expect(200);
    });

    it('validates the shipping details', async () => {
      const variant = await createVariant(2, 40);
      const invalid = await ctx
        .http()
        .post('/api/checkout/orders')
        .send({ items: [{ variantId: variant.id, quantity: 1 }], shipping: { ...shipping, email: 'nope', country: 'ZZZ' }, contactChannel: 'email' });
      expect(invalid.status).toBe(400);
    });

    it('refuses a state that is not Venezuelan and keeps the chosen one on the order', async () => {
      const variant = await createVariant(2, 40);
      const place = (state: string) =>
        ctx
          .http()
          .post('/api/checkout/orders')
          .send({ items: [{ variantId: variant.id, quantity: 1 }], shipping: { ...shipping, state }, contactChannel: 'email' });

      await place('Texas').expect(400);

      const { body } = await place('Zulia').expect(201);
      expect(body.shipping.details).toMatchObject({ state: 'Zulia', country: 'VE' });

      const stored = await asAdmin(ctx.http().get(`/api/checkout/orders/${body.id}`)).expect(200);
      expect(stored.body.shipping.details.state).toBe('Zulia');
    });

    it('hides the address and payer data of a guest order from anyone but an admin', async () => {
      const variant = await createVariant(2, 40);
      const placed = await ctx
        .http()
        .post('/api/checkout/orders')
        .send({ items: [{ variantId: variant.id, quantity: 1 }], shipping, contactChannel: 'email' })
        .expect(201);

      const anonymous = await ctx.http().get(`/api/checkout/orders/${placed.body.id}`).expect(200);
      expect(anonymous.body).toMatchObject({ id: placed.body.id, number: placed.body.number, total: placed.body.total, shipping: null, customerId: null });
      expect(anonymous.body.items).toHaveLength(1);
      expect(JSON.stringify(anonymous.body)).not.toContain(shipping.address);

      const admin = await asAdmin(ctx.http().get(`/api/checkout/orders/${placed.body.id}`)).expect(200);
      expect(admin.body.shipping.details.address).toBe(shipping.address);
    });
  });

  describe('PayPal', () => {
    it('creates the PayPal order from a server-side quote and captures it into a paid order', async () => {
      const variant = await createVariant(4, 40);
      const items = [{ variantId: variant.id, quantity: 2 }];

      const created = await ctx.http().post('/api/checkout/paypal/orders').send({ items, shipping }).expect(201);
      expect(created.body).toMatchObject({ amount: 88, currency: 'USD' });
      expect(ctx.gateway.created.at(-1)).toMatchObject({ itemTotal: 88, shippingCost: 0, total: 88 + 0 });

      const captured = await ctx
        .http()
        .post(`/api/checkout/paypal/orders/${created.body.providerOrderId}/capture`)
        .expect(200);

      expect(captured.body).toMatchObject({
        status: 'paid',
        payment: { method: 'paypal', payerEmail: 'payer@example.com' },
      });
      expect(captured.body.payment.transactionId).toBe(`TX-${created.body.providerOrderId}`);
      expect(captured.body.total).toBe(captured.body.items[0].total);
      expect(await stockOf(variant.id)).toBe(2);
    });

    it('is idempotent: capturing twice returns the same order and takes stock once', async () => {
      const variant = await createVariant(4, 40);
      const created = await ctx
        .http()
        .post('/api/checkout/paypal/orders')
        .send({ items: [{ variantId: variant.id, quantity: 1 }], shipping })
        .expect(201);
      const capture = () => ctx.http().post(`/api/checkout/paypal/orders/${created.body.providerOrderId}/capture`);

      const first = await capture().expect(200);
      const calls = ctx.gateway.captureCalls;
      const second = await capture().expect(200);

      expect(second.body.id).toBe(first.body.id);
      expect(ctx.gateway.captureCalls).toBe(calls);
      expect(await stockOf(variant.id)).toBe(3);
    });

    it('refuses to create the order when the captured amount differs from the quote', async () => {
      const variant = await createVariant(4, 40);
      const created = await ctx
        .http()
        .post('/api/checkout/paypal/orders')
        .send({ items: [{ variantId: variant.id, quantity: 1 }], shipping })
        .expect(201);

      ctx.gateway.captureOverride = { amount: 1 };
      const mismatch = await ctx.http().post(`/api/checkout/paypal/orders/${created.body.providerOrderId}/capture`);
      ctx.gateway.captureOverride = {};

      expect(mismatch.status).toBe(409);
      expect(mismatch.body.code).toBe('amount_mismatch');
      expect(await stockOf(variant.id)).toBe(4);
    });

    it('lets the buyer retry when the payment was not completed', async () => {
      const variant = await createVariant(4, 40);
      const created = await ctx
        .http()
        .post('/api/checkout/paypal/orders')
        .send({ items: [{ variantId: variant.id, quantity: 1 }], shipping })
        .expect(201);
      const capture = () => ctx.http().post(`/api/checkout/paypal/orders/${created.body.providerOrderId}/capture`);

      ctx.gateway.captureOverride = { status: 'declined' };
      const declined = await capture();
      ctx.gateway.captureOverride = {};
      expect(declined.status).toBe(422);
      expect(declined.body.code).toBe('payment_not_completed');

      await capture().expect(200);
    });

    it('hides a signed-in buyer\'s payment from other people', async () => {
      const variant = await createVariant(4, 40);
      const buyer = await register();
      const created = await ctx
        .http()
        .post('/api/checkout/paypal/orders')
        .set('authorization', `Bearer ${buyer.token}`)
        .send({ items: [{ variantId: variant.id, quantity: 1 }], shipping })
        .expect(201);

      await ctx.http().post(`/api/checkout/paypal/orders/${created.body.providerOrderId}/capture`).expect(404);
      const ok = await ctx
        .http()
        .post(`/api/checkout/paypal/orders/${created.body.providerOrderId}/capture`)
        .set('authorization', `Bearer ${buyer.token}`)
        .expect(200);
      expect(ok.body.userId).toBe(buyer.user.id);
    });

    it('keeps a captured payment as a pending order when stock ran out in between', async () => {
      const variant = await createVariant(1, 40);
      const created = await ctx
        .http()
        .post('/api/checkout/paypal/orders')
        .send({ items: [{ variantId: variant.id, quantity: 1 }], shipping })
        .expect(201);

      // Somebody else pays for the last unit first.
      const faster = await ctx
        .http()
        .post('/api/checkout/paypal/orders')
        .send({ items: [{ variantId: variant.id, quantity: 1 }], shipping })
        .expect(201);
      const firstToPay = await ctx.http().post(`/api/checkout/paypal/orders/${faster.body.providerOrderId}/capture`).expect(200);
      expect(firstToPay.body.status).toBe('paid');

      const captured = await ctx.http().post(`/api/checkout/paypal/orders/${created.body.providerOrderId}/capture`).expect(200);
      expect(captured.body.status).toBe('pending');
      expect(captured.body.payment.transactionId).toEqual(expect.any(String));
      expect(await stockOf(variant.id)).toBe(0);
    });

    it('returns 404 for an unknown PayPal order', async () => {
      await ctx.http().post('/api/checkout/paypal/orders/UNKNOWN/capture').expect(404);
    });
  });

  describe('profile', () => {
    it('prefills the account email and persists what the customer saves', async () => {
      const buyer = await register();
      const auth = { authorization: `Bearer ${buyer.token}` };

      await ctx.http().get('/api/profile').expect(401);
      const empty = await ctx.http().get('/api/profile').set(auth).expect(200);
      expect(empty.body).toMatchObject({ email: buyer.user.email, firstName: '', state: '', country: 'VE' });

      await ctx.http().put('/api/profile').set(auth).send({ ...shipping, email: 'not-an-email' }).expect(400);
      await ctx.http().put('/api/profile').set(auth).send({ ...shipping, documentId: '' }).expect(400);
      await ctx.http().put('/api/profile').set(auth).send({ ...shipping, documentId: 'abc' }).expect(400);
      const saved = await ctx.http().put('/api/profile').set(auth).send({ ...shipping, city: 'Valencia', state: 'Carabobo' }).expect(200);
      expect(saved.body).toMatchObject({ city: 'Valencia', state: 'Carabobo', documentId: 'V12345678', country: 'VE' });

      const again = await ctx.http().get('/api/profile').set(auth).expect(200);
      expect(again.body).toMatchObject({ city: 'Valencia', state: 'Carabobo', firstName: 'Bea' });
    });

    it('requires a state, and a real Venezuelan one for a Venezuelan address', async () => {
      const buyer = await register();
      const auth = { authorization: `Bearer ${buyer.token}` };
      const { state: _omitted, ...withoutState } = shipping;

      await ctx.http().put('/api/profile').set(auth).send(withoutState).expect(400);
      await ctx.http().put('/api/profile').set(auth).send({ ...shipping, state: '' }).expect(400);
      await ctx.http().put('/api/profile').set(auth).send({ ...shipping, state: 'Texas' }).expect(400);
      await ctx.http().put('/api/profile').set(auth).send({ ...shipping, state: 'miranda' }).expect(400);
      await ctx.http().put('/api/profile').set(auth).send({ ...shipping, state: 'Zulia' }).expect(200);
    });

    it('does not restrict the state of an address outside Venezuela', async () => {
      const buyer = await register();
      const auth = { authorization: `Bearer ${buyer.token}` };

      const saved = await ctx.http().put('/api/profile').set(auth).send({ ...shipping, city: 'Madrid', state: 'Madrid', country: 'ES' }).expect(200);
      expect(saved.body).toMatchObject({ city: 'Madrid', state: 'Madrid', country: 'ES' });
    });
  });

  describe('back office orders and customers', () => {
    it('manages customers', async () => {
      const email = `${uniqueName('cus')}@example.com`;
      const created = await asAdmin(ctx.http().post('/api/admin/customers'))
        .send({ firstName: 'Cleo', lastName: 'Cust', email, documentId: 'V12345678' })
        .expect(201);
      await asAdmin(ctx.http().post('/api/admin/customers')).send({ firstName: 'Dup', lastName: 'Cust', email: email.toUpperCase(), documentId: 'V12345678' }).expect(409);

      await asAdmin(ctx.http().put(`/api/admin/customers/${created.body.id}`)).send({ firstName: 'Cleo', lastName: 'Renamed', email, documentId: 'V87654321' }).expect(200);
      const page = await asAdmin(ctx.http().get('/api/admin/customers?pageSize=2')).expect(200);
      expect(page.body.items).toHaveLength(2);
      await asAdmin(ctx.http().delete(`/api/admin/customers/${created.body.id}`)).expect(204);
    });

    it('creates and edits an order with server-side totals', async () => {
      const variant = await createVariant(10, 100);
      const customers = await asAdmin(ctx.http().get('/api/admin/customers/all')).expect(200);
      const customerId = customers.body[0].id;

      const created = await asAdmin(ctx.http().post('/api/admin/orders'))
        .send({ customerId, status: 'pending', items: [{ variantId: variant.id, quantity: 2, discount: 10 }] })
        .expect(201);
      expect(created.body).toMatchObject({ subtotal: 200, discount: 20, tax: 18, total: 198, status: 'pending' });
      expect(created.body.items[0]).toMatchObject({ price: 100, discount: 10, tax: 10, total: 198 });
      expect(await stockOf(variant.id)).toBe(10);

      const updated = await asAdmin(ctx.http().put(`/api/admin/orders/${created.body.id}`))
        .send({ customerId, status: 'shipped', items: [{ variantId: variant.id, quantity: 1 }] })
        .expect(200);
      expect(updated.body.status).toBe('shipped');
      expect(updated.body.items[0].price).toBe(100);

      const list = await asAdmin(ctx.http().get('/api/admin/orders?pageSize=3')).expect(200);
      expect(list.body.items[0]).toEqual(expect.objectContaining({ number: expect.stringMatching(/^BD-/), customerName: expect.any(String) }));

    });

    it('keeps the shipping cost in the total when an admin edits a storefront order', async () => {
      const variant = await createVariant(5, 10);
      const placed = await ctx
        .http()
        .post('/api/checkout/orders')
        .send({ items: [{ variantId: variant.id, quantity: 1 }], shipping, contactChannel: 'email' })
        .expect(201);
      expect(placed.body.shipping.cost).toBe(5.99);
      expect(placed.body.total).toBe(16.99);

      const edited = await asAdmin(ctx.http().put(`/api/admin/orders/${placed.body.id}`))
        .send({ customerId: placed.body.customerId, status: 'paid', items: [{ variantId: variant.id, quantity: 2 }] })
        .expect(200);
      expect(edited.body.status).toBe('paid');
      expect(edited.body.total).toBe(27.99);
      expect(edited.body.shipping.cost).toBe(5.99);
      expect(edited.body.payment.method).toBe('contact');
    });
  });
});
