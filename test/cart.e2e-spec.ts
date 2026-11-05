import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, uniqueName } from './support/test-app.js';

describe('Saved cart', () => {
  let ctx: TestContext;
  let admin: string;

  const asAdmin = (req: import('supertest').Test) =>
    req.set('authorization', `Bearer ${admin}`);
  const as = (token: string, req: import('supertest').Test) =>
    req.set('authorization', `Bearer ${token}`);

  const register = async () => {
    const username = uniqueName('cartuser');
    const { body } = await ctx
      .http()
      .post('/api/auth/register')
      .send({
        username,
        password: 'secret-pass-1',
        email: `${username}@example.com`,
      })
      .expect(201);
    return body.accessToken as string;
  };

  const createVariant = async (
    stock: number,
    extra: { published?: boolean } = {},
  ) => {
    const sku = uniqueName('CART').toUpperCase();
    const { body } = await asAdmin(ctx.http().post('/api/admin/products'))
      .send({
        name: `Cart ${sku}`,
        published: extra.published ?? true,
        variants: [
          {
            name: `Cart ${sku}`,
            sku,
            stock,
            price: 20,
            discount: 50,
            tax: 10,
            image: 'https://cdn.example.com/img.webp',
          },
        ],
      })
      .expect(201);
    return {
      variant: body.variants[0] as { id: string },
      productId: body.id as string,
    };
  };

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

  it('is only available to signed-in users', async () => {
    await ctx.http().get('/api/cart').expect(401);
    await ctx.http().put('/api/cart').send({ items: [] }).expect(401);
  });

  it('saves the cart and prices it from the catalog', async () => {
    const token = await register();
    const { variant, productId } = await createVariant(10);

    expect(
      (await as(token, ctx.http().get('/api/cart')).expect(200)).body,
    ).toEqual([]);

    const saved = await as(token, ctx.http().put('/api/cart'))
      .send({ items: [{ variantId: variant.id, quantity: 2 }] })
      .expect(200);
    // 20 + 10% tax - 50% discount = 11
    expect(saved.body).toEqual([
      expect.objectContaining({
        variantId: variant.id,
        productId,
        quantity: 2,
        unitPrice: 11,
        image: 'https://cdn.example.com/img.webp',
      }),
    ]);

    const reloaded = await as(token, ctx.http().get('/api/cart')).expect(200);
    expect(reloaded.body).toEqual(saved.body);
  });

  it('keeps every user cart private', async () => {
    const [alice, bob] = [await register(), await register()];
    const { variant } = await createVariant(10);
    await as(alice, ctx.http().put('/api/cart'))
      .send({ items: [{ variantId: variant.id, quantity: 1 }] })
      .expect(200);

    expect(
      (await as(bob, ctx.http().get('/api/cart')).expect(200)).body,
    ).toEqual([]);
  });

  it('merges a guest cart into the saved one, summing quantities', async () => {
    const token = await register();
    const [one, two] = [await createVariant(10), await createVariant(10)];
    await as(token, ctx.http().put('/api/cart'))
      .send({ items: [{ variantId: one.variant.id, quantity: 2 }] })
      .expect(200);

    const merged = await as(token, ctx.http().post('/api/cart/merge'))
      .send({
        items: [
          { variantId: one.variant.id, quantity: 3 },
          { variantId: two.variant.id, quantity: 1 },
        ],
      })
      .expect(201);

    expect(
      merged.body.map((line: { variantId: string; quantity: number }) => [
        line.variantId,
        line.quantity,
      ]),
    ).toEqual([
      [one.variant.id, 5],
      [two.variant.id, 1],
    ]);
  });

  it('never keeps more units than the stock or the per-item limit', async () => {
    const token = await register();
    const scarce = await createVariant(3);

    const saved = await as(token, ctx.http().put('/api/cart'))
      .send({ items: [{ variantId: scarce.variant.id, quantity: 50 }] })
      .expect(200);
    expect(saved.body[0].quantity).toBe(3);
  });

  it('drops lines that cannot be bought anymore', async () => {
    const token = await register();
    const [alive, hidden, retired, soldOut] = [
      await createVariant(5),
      await createVariant(5, { published: false }),
      await createVariant(5),
      await createVariant(0),
    ];
    const items = [alive, hidden, retired, soldOut].map(({ variant }) => ({
      variantId: variant.id,
      quantity: 1,
    }));

    const saved = await as(token, ctx.http().put('/api/cart'))
      .send({ items })
      .expect(200);
    expect(
      saved.body.map((line: { variantId: string }) => line.variantId),
    ).toEqual([alive.variant.id, retired.variant.id]);

    // A product removed later disappears from the saved cart on the next read.
    await asAdmin(
      ctx.http().delete(`/api/admin/products/${retired.productId}`),
    ).expect(204);
    const reloaded = await as(token, ctx.http().get('/api/cart')).expect(200);
    expect(
      reloaded.body.map((line: { variantId: string }) => line.variantId),
    ).toEqual([alive.variant.id]);
  });

  it('validates the body and clears the cart', async () => {
    const token = await register();
    const { variant } = await createVariant(5);

    await as(token, ctx.http().put('/api/cart'))
      .send({ items: [{ variantId: 'nope', quantity: 1 }] })
      .expect(400);
    await as(token, ctx.http().put('/api/cart'))
      .send({ items: [{ variantId: variant.id, quantity: 0 }] })
      .expect(400);
    await as(token, ctx.http().put('/api/cart')).send({}).expect(400);

    await as(token, ctx.http().put('/api/cart'))
      .send({ items: [{ variantId: variant.id, quantity: 1 }] })
      .expect(200);
    await as(token, ctx.http().delete('/api/cart')).expect(204);
    expect(
      (await as(token, ctx.http().get('/api/cart')).expect(200)).body,
    ).toEqual([]);
  });
});
