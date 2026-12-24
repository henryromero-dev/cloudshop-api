import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, uniqueName } from './support/test-app.js';

describe('Store settings', () => {
  let ctx: TestContext;
  let admin: string;

  const asAdmin = (req: import('supertest').Test) =>
    req.set('authorization', `Bearer ${admin}`);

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

  it('is closed to anonymous visitors and to customers', async () => {
    await ctx.http().get('/api/admin/settings').expect(401);
    await ctx.http().put('/api/admin/settings').send({ orderNotificationEmail: null }).expect(401);

    const username = uniqueName('shopper');
    const { body } = await ctx.http().post('/api/auth/register').send({ username, password: 'secret-pass-1' });
    const customer = `Bearer ${body.accessToken}`;
    await ctx.http().get('/api/admin/settings').set('authorization', customer).expect(403);
    await ctx
      .http()
      .put('/api/admin/settings')
      .set('authorization', customer)
      .send({ orderNotificationEmail: 'x@example.com' })
      .expect(403);
  });

  it('saves the notification email, returns it, and clears it again', async () => {
    const saved = await asAdmin(ctx.http().put('/api/admin/settings'))
      .send({ orderNotificationEmail: ' owner@example.com ' })
      .expect(200);
    expect(saved.body).toEqual({ orderNotificationEmail: 'owner@example.com' });

    const read = await asAdmin(ctx.http().get('/api/admin/settings')).expect(200);
    expect(read.body).toEqual({ orderNotificationEmail: 'owner@example.com' });

    const cleared = await asAdmin(ctx.http().put('/api/admin/settings'))
      .send({ orderNotificationEmail: null })
      .expect(200);
    expect(cleared.body).toEqual({ orderNotificationEmail: null });

    await asAdmin(ctx.http().put('/api/admin/settings')).send({ orderNotificationEmail: 'owner@example.com' }).expect(200);
    const blank = await asAdmin(ctx.http().put('/api/admin/settings')).send({ orderNotificationEmail: '' }).expect(200);
    expect(blank.body).toEqual({ orderNotificationEmail: null });
  });

  it('keeps several emails separated by commas, tidied up', async () => {
    const saved = await asAdmin(ctx.http().put('/api/admin/settings'))
      .send({ orderNotificationEmail: ' owner@example.com ,partner@example.com;owner@example.com' })
      .expect(200);

    expect(saved.body).toEqual({ orderNotificationEmail: 'owner@example.com, partner@example.com' });
  });

  it('refuses a list with one address that is not an email, or with too many', async () => {
    for (const orderNotificationEmail of ['owner@example.com, nope', Array.from({ length: 11 }, (_, i) => `a${i}@example.com`).join(',')]) {
      await asAdmin(ctx.http().put('/api/admin/settings')).send({ orderNotificationEmail }).expect(400);
    }
  });

  it('refuses anything that is not an email', async () => {
    for (const orderNotificationEmail of ['not-an-email', 42, `${'a'.repeat(250)}@example.com`]) {
      await asAdmin(ctx.http().put('/api/admin/settings')).send({ orderNotificationEmail }).expect(400);
    }
    await asAdmin(ctx.http().put('/api/admin/settings')).send({}).expect(400);
    await asAdmin(ctx.http().put('/api/admin/settings')).send({ orderNotificationEmail: 'a@b.co', extra: 1 }).expect(400);
  });

  it('charges shipping by the weight rates an admin saves, skipping products that ship free', async () => {
    const url = '/api/admin/settings/shipping';
    const original = (await asAdmin(ctx.http().get(url)).expect(200)).body;
    await ctx.http().get(url).expect(401);

    const variantOf = async (weight: number, freeShipping: boolean) => {
      const sku = uniqueName('SH').toUpperCase();
      const { body } = await asAdmin(ctx.http().post('/api/admin/products'))
        .send({
          name: sku,
          weight,
          freeShipping,
          published: true,
          variants: [{ name: sku, sku, stock: 20, price: 10, image: 'https://cdn.example.com/img.webp' }],
        })
        .expect(201);
      expect(body.freeShipping).toBe(freeShipping);
      return body.variants[0].id as string;
    };
    const heavy = await variantOf(0.8, false);
    const gift = await variantOf(30, true);
    const quote = async (...items: [string, number][]) =>
      (
        await ctx
          .http()
          .post('/api/checkout/quote')
          .send({ items: items.map(([variantId, quantity]) => ({ variantId, quantity })) })
          .expect(200)
      ).body.shippingCost as number;

    try {
      const saved = await asAdmin(ctx.http().put(url))
        .send({ rates: [{ upToKg: 2, cost: 8 }, { upToKg: 1, cost: 4 }], overCost: 40, freeFromEnabled: false, freeFrom: 0 })
        .expect(200);
      expect(saved.body.rates).toEqual([{ upToKg: 1, cost: 4 }, { upToKg: 2, cost: 8 }]);

      expect(await quote([heavy, 1], [gift, 1])).toBe(4);
      expect(await quote([heavy, 2])).toBe(8);
      expect(await quote([heavy, 3])).toBe(40);
      expect(await quote([gift, 2])).toBe(0);
      const config = await ctx.http().get('/api/checkout/config').expect(200);
      expect(config.body.freeShippingThreshold).toBeNull();

      await asAdmin(ctx.http().put(url))
        .send({ ...saved.body, rates: [{ upToKg: 1, cost: 4 }, { upToKg: 1, cost: 5 }] })
        .expect(400);
      await asAdmin(ctx.http().put(url)).send({ ...saved.body, overCost: -1 }).expect(400);
    } finally {
      await asAdmin(ctx.http().put(url)).send(original).expect(200);
    }
  });
});
