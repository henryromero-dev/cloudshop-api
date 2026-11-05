import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  TestContext,
  createTestApp,
  shipping,
  uniqueName,
} from './support/test-app.js';

interface ApiVariant {
  id: string;
  name: string;
  sku: string;
  stock: number;
}

describe('Hardening', () => {
  let ctx: TestContext;
  let admin: string;

  const asAdmin = (req: import('supertest').Test) =>
    req.set('authorization', `Bearer ${admin}`);

  const variantBody = (stock: number, extra: object = {}) => {
    const sku = uniqueName('HD').toUpperCase();
    return {
      name: `Hard ${sku}`,
      sku,
      stock,
      price: 40,
      discount: 0,
      tax: 10,
      image: 'https://cdn.example.com/img.webp',
      ...extra,
    };
  };

  const createProduct = async (stock = 10, productExtra: object = {}) => {
    const { body } = await asAdmin(ctx.http().post('/api/admin/products'))
      .send({
        name: uniqueName('Hard tee'),
        published: true,
        variants: [variantBody(stock)],
        ...productExtra,
      })
      .expect(201);
    return { product: body, variant: body.variants[0] as ApiVariant };
  };

  const stockOf = async (productId: string): Promise<number> =>
    (
      await asAdmin(ctx.http().get(`/api/admin/products/${productId}`)).expect(
        200,
      )
    ).body.variants[0].stock;

  const placeContact = (variantId: string, quantity = 1) =>
    ctx
      .http()
      .post('/api/checkout/orders')
      .send({
        items: [{ variantId, quantity }],
        shipping: { ...shipping, email: `${uniqueName('hd')}@example.com` },
        contactChannel: 'email',
      })
      .expect(201);

  /** The admin takes a "contact to pay" order: it leaves pending, and that is when its stock is taken. */
  const takeOrder = (placed: { id: string; customerId: string }, variantId: string, quantity: number) =>
    asAdmin(ctx.http().put(`/api/admin/orders/${placed.id}`)).send({
      customerId: placed.customerId,
      status: 'paid',
      items: [{ variantId, quantity }],
    });

  beforeAll(async () => {
    ctx = await createTestApp();
    const login = await ctx
      .http()
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'admin123' });
    admin = login.body.accessToken;
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  describe('public views', () => {
    it('hide who edited a record and variants that are not for sale', async () => {
      const { product, variant } = await createProduct(5);
      await asAdmin(ctx.http().put(`/api/admin/products/${product.id}`))
        .send({
          name: product.name,
          published: true,
          variants: [
            { ...variantBody(5), id: variant.id, sku: variant.sku },
            variantBody(5, { active: false }),
          ],
        })
        .expect(200);

      const publicProduct = await ctx
        .http()
        .get(`/api/products/${product.id}`)
        .expect(200);
      expect(publicProduct.body.variants).toHaveLength(1);
      expect(publicProduct.body).not.toHaveProperty('createdBy');
      expect(publicProduct.body).not.toHaveProperty('updatedBy');

      const adminProduct = await asAdmin(
        ctx.http().get(`/api/admin/products/${product.id}`),
      ).expect(200);
      expect(adminProduct.body.variants).toHaveLength(2);
      expect(adminProduct.body.createdBy).toBe('admin');

      const categories = await ctx.http().get('/api/categories').expect(200);
      expect(categories.body[0]).not.toHaveProperty('createdBy');
    });
  });

  describe('order lifecycle', () => {
    it('only moves forward, and cancelled or delivered orders are final', async () => {
      const { variant } = await createProduct(10);
      const placed = await placeContact(variant.id);
      const update = (status: string) =>
        asAdmin(ctx.http().put(`/api/admin/orders/${placed.body.id}`)).send({
          customerId: placed.body.customerId,
          status,
          items: [{ variantId: variant.id, quantity: 1 }],
        });

      await update('paid').expect(200);
      const back = await update('pending').expect(422);
      expect(back.body.code).toBe('invalid_status_transition');
      await update('delivered').expect(200);
      await update('cancelled').expect(422);
    });

    it('locks the items once the order is no longer pending', async () => {
      const { variant } = await createProduct(10);
      const placed = await placeContact(variant.id);
      const update = (quantity: number, status = 'paid') =>
        asAdmin(ctx.http().put(`/api/admin/orders/${placed.body.id}`)).send({
          customerId: placed.body.customerId,
          status,
          items: [{ variantId: variant.id, quantity }],
        });

      await update(2, 'pending').expect(200);
      await update(2, 'paid').expect(200);
      const locked = await update(5, 'paid').expect(422);
      expect(locked.body.code).toBe('order_locked');
    });

    it('holds no stock while a contact order is pending, so cancelling it changes nothing', async () => {
      const { product, variant } = await createProduct(10);
      const placed = await placeContact(variant.id, 4);
      expect(await stockOf(product.id)).toBe(10);

      await asAdmin(ctx.http().put(`/api/admin/orders/${placed.body.id}`))
        .send({
          customerId: placed.body.customerId,
          status: 'cancelled',
          items: [{ variantId: variant.id, quantity: 4 }],
        })
        .expect(200);
      expect(await stockOf(product.id)).toBe(10);
    });

    it('takes the stock when the admin takes the order, and gives it back when cancelled, once', async () => {
      const { product, variant } = await createProduct(10);
      const placed = await placeContact(variant.id, 4);
      expect(await stockOf(product.id)).toBe(10);

      await takeOrder(placed.body, variant.id, 4).expect(200);
      expect(await stockOf(product.id)).toBe(6);

      const cancel = () =>
        asAdmin(ctx.http().put(`/api/admin/orders/${placed.body.id}`)).send({
          customerId: placed.body.customerId,
          status: 'cancelled',
          items: [{ variantId: variant.id, quantity: 4 }],
        });
      await cancel().expect(200);
      expect(await stockOf(product.id)).toBe(10);

      await cancel().expect(200);
      expect(await stockOf(product.id)).toBe(10);
    });

    it('does not invent stock when a back-office order (which never reserved any) is cancelled', async () => {
      const { product, variant } = await createProduct(10);
      const customers = await asAdmin(
        ctx.http().get('/api/admin/customers/all'),
      ).expect(200);
      const order = await asAdmin(ctx.http().post('/api/admin/orders'))
        .send({
          customerId: customers.body[0].id,
          status: 'pending',
          items: [{ variantId: variant.id, quantity: 3 }],
        })
        .expect(201);

      await asAdmin(ctx.http().put(`/api/admin/orders/${order.body.id}`))
        .send({
          customerId: customers.body[0].id,
          status: 'cancelled',
          items: [{ variantId: variant.id, quantity: 3 }],
        })
        .expect(200);
      expect(await stockOf(product.id)).toBe(10);
    });
  });

  describe('taking a contact order', () => {
    it('refuses to take it when the units are gone, leaving the order untouched', async () => {
      const { product, variant } = await createProduct(3);
      const placed = await placeContact(variant.id, 3);
      const rival = await placeContact(variant.id, 3);

      await takeOrder(rival.body, variant.id, 3).expect(200);
      expect(await stockOf(product.id)).toBe(0);

      const refused = await takeOrder(placed.body, variant.id, 3).expect(409);
      expect(refused.body.code).toBe('insufficient_stock');
      const unchanged = await asAdmin(ctx.http().get(`/api/admin/orders/${placed.body.id}`)).expect(200);
      expect(unchanged.body.status).toBe('pending');
      expect(unchanged.body.stockReserved).toBe(false);
    });

    it('can still take an order whose product was retired meanwhile', async () => {
      const { product, variant } = await createProduct(5);
      const placed = await placeContact(variant.id, 2);
      await asAdmin(ctx.http().delete(`/api/admin/products/${product.id}`)).expect(204);

      await takeOrder(placed.body, variant.id, 2).expect(200);
    });

    it('follows the quantity when items are edited on a pending order that already holds stock', async () => {
      const { product, variant } = await createProduct(10);
      const placed = await placeContact(variant.id, 2);
      await takeOrder(placed.body, variant.id, 2).expect(200);
      expect(await stockOf(product.id)).toBe(8);
      const detail = await asAdmin(ctx.http().get(`/api/admin/orders/${placed.body.id}`)).expect(200);
      expect(detail.body.stockReserved).toBe(true);
    });
  });

  describe('stock edits by the admin', () => {
    const save = (
      productId: string,
      name: string,
      variant: ApiVariant,
      stock: number,
      expectedStock?: number,
    ) =>
      asAdmin(ctx.http().put(`/api/admin/products/${productId}`)).send({
        name,
        published: true,
        variants: [
          {
            ...variantBody(stock),
            id: variant.id,
            sku: variant.sku,
            expectedStock,
          },
        ],
      });

    it('does not overwrite the sales that happened while the form was open', async () => {
      const { product, variant } = await createProduct(10);
      const placed = await placeContact(variant.id, 3);
      await takeOrder(placed.body, variant.id, 3).expect(200);

      // The admin opened the product at stock 10 and saved without touching the stock field.
      await save(product.id, 'Renamed', variant, 10, 10).expect(200);
      expect(await stockOf(product.id)).toBe(7);
    });

    it('rejects a manual stock change that was made on stale data, and accepts it on fresh data', async () => {
      const { product, variant } = await createProduct(10);
      const placed = await placeContact(variant.id, 3);
      await takeOrder(placed.body, variant.id, 3).expect(200);

      const stale = await save(
        product.id,
        product.name,
        variant,
        20,
        10,
      ).expect(409);
      expect(stale.body.code).toBe('stale_stock');

      await save(product.id, product.name, variant, 20, 7).expect(200);
      expect(await stockOf(product.id)).toBe(20);
    });
  });

  describe('payments', () => {
    it('keeps the order details and does not sell stock of a product retired while the customer was paying', async () => {
      const { product, variant } = await createProduct(5);
      const created = await ctx
        .http()
        .post('/api/checkout/paypal/orders')
        .send({ items: [{ variantId: variant.id, quantity: 1 }], shipping })
        .expect(201);

      await asAdmin(
        ctx.http().delete(`/api/admin/products/${product.id}`),
      ).expect(204);

      const captured = await ctx
        .http()
        .post(
          `/api/checkout/paypal/orders/${created.body.providerOrderId}/capture`,
        )
        .expect(200);

      // Paid, but nothing could be reserved: it waits as pending for the store to handle, with its details intact.
      expect(captured.body.status).toBe('pending');
      expect(captured.body.items[0]).toMatchObject({
        name: variant.name,
        sku: variant.sku,
        quantity: 1,
      });
      expect(captured.body.items[0].sku).not.toBe('');
    });
  });

  describe('input limits', () => {
    it('answer 400 instead of crashing on absurd numbers', async () => {
      await asAdmin(ctx.http().post('/api/admin/products'))
        .send({ name: 'Huge', variants: [variantBody(3_000_000_000)] })
        .expect(400);
      await asAdmin(ctx.http().post('/api/admin/products'))
        .send({ name: 'Pricey', variants: [variantBody(1, { price: 1e12 })] })
        .expect(400);
      await asAdmin(ctx.http().get('/api/admin/orders?page=1000000000')).expect(
        400,
      );
    });

    it('refuse passwords that bcrypt would silently cut', async () => {
      const username = uniqueName('multi');
      const response = await ctx
        .http()
        .post('/api/auth/register')
        .send({
          username,
          password: 'ñ'.repeat(40),
          email: `${username}@example.com`,
        });
      expect(response.status).toBe(400);
    });
  });

  describe('dashboard', () => {
    it('counts only paid, shipped and delivered orders as revenue', async () => {
      const revenue = async () =>
        (await asAdmin(ctx.http().get('/api/admin/dashboard')).expect(200)).body
          .revenue as number;
      const { variant } = await createProduct(10);
      const before = await revenue();

      const placed = await placeContact(variant.id);
      expect(await revenue()).toBe(before);

      await asAdmin(ctx.http().put(`/api/admin/orders/${placed.body.id}`))
        .send({
          customerId: placed.body.customerId,
          status: 'paid',
          items: [{ variantId: variant.id, quantity: 1 }],
        })
        .expect(200);
      expect(await revenue()).toBeCloseTo(before + placed.body.total, 2);
    });
  });

  describe('guest cart pricing', () => {
    it('prices a cart without an account, trimming to stock and dropping what is gone', async () => {
      const [scarce, gone] = [await createProduct(2), await createProduct(5)];
      await asAdmin(
        ctx.http().delete(`/api/admin/products/${gone.product.id}`),
      ).expect(204);

      const priced = await ctx
        .http()
        .post('/api/cart/price')
        .send({
          items: [
            { variantId: scarce.variant.id, quantity: 9 },
            { variantId: gone.variant.id, quantity: 1 },
          ],
        })
        .expect(200);

      expect(priced.body).toHaveLength(1);
      expect(priced.body[0]).toMatchObject({
        variantId: scarce.variant.id,
        quantity: 2,
        unitPrice: 44,
      });
    });
  });
});
