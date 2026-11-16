import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, uniqueName } from './support/test-app.js';

interface Customer {
  token: string;
}

describe('Wishlist', () => {
  let ctx: TestContext;
  let admin: string;
  let ana: Customer;
  let bea: Customer;

  const bearer = (token: string) => `Bearer ${token}`;
  const asAdmin = (req: import('supertest').Test) => req.set('authorization', bearer(admin));
  const as = (customer: Customer, req: import('supertest').Test) => req.set('authorization', bearer(customer.token));

  const register = async (): Promise<Customer> => {
    const username = uniqueName('wish');
    const { body } = await ctx
      .http()
      .post('/api/auth/register')
      .send({ username, password: 'secret-pass-1', email: `${username}@example.com` })
      .expect(201);
    return { token: body.accessToken as string };
  };

  const createProduct = async (published = true) => {
    const sku = uniqueName('WL').toUpperCase();
    const { body } = await asAdmin(ctx.http().post('/api/admin/products'))
      .send({
        name: `Wish ${sku}`,
        published,
        variants: [{ name: `Wish ${sku}`, sku, stock: 10, price: 20, discount: 0, tax: 0, image: 'https://cdn.example.com/img.webp' }],
      })
      .expect(201);
    return body.id as string;
  };

  const saved = async (customer: Customer) => (await as(customer, ctx.http().get('/api/wishlist')).expect(200)).body as { id: string; name: string }[];
  const save = (customer: Customer, productId: string) => as(customer, ctx.http().put(`/api/wishlist/${productId}`));

  beforeAll(async () => {
    ctx = await createTestApp();
    const login = await ctx.http().post('/api/auth/login').send({ username: 'admin', password: 'admin123' });
    admin = login.body.accessToken;
    ana = await register();
    bea = await register();
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('is only for signed-in customers', async () => {
    const id = await createProduct();

    await ctx.http().get('/api/wishlist').expect(401);
    await ctx.http().put(`/api/wishlist/${id}`).expect(401);
    await ctx.http().delete(`/api/wishlist/${id}`).expect(401);
  });

  it('starts empty', async () => {
    expect(await saved(bea)).toEqual([]);
  });

  it('saves products and lists them as the storefront shows them, most recent first', async () => {
    const first = await createProduct();
    const second = await createProduct();

    await save(ana, first).expect(204);
    await save(ana, second).expect(204);

    const list = await saved(ana);
    expect(list.map((product) => product.id)).toEqual([second, first]);
    expect(list[0]).toHaveProperty('variants');
    expect(list[0]).not.toHaveProperty('createdBy');
  });

  it('keeps each customer list apart', async () => {
    const id = await createProduct();
    await save(ana, id).expect(204);

    expect((await saved(bea)).map((product) => product.id)).not.toContain(id);
  });

  it('can be repeated: saving twice or removing what is not there is not an error', async () => {
    const id = await createProduct();

    await save(ana, id).expect(204);
    await save(ana, id).expect(204);
    expect((await saved(ana)).filter((product) => product.id === id)).toHaveLength(1);

    await as(ana, ctx.http().delete(`/api/wishlist/${id}`)).expect(204);
    await as(ana, ctx.http().delete(`/api/wishlist/${id}`)).expect(204);
    expect((await saved(ana)).map((product) => product.id)).not.toContain(id);
  });

  it('refuses what is not a product that is for sale', async () => {
    const draft = await createProduct(false);

    await save(ana, draft).expect(404);
    await save(ana, '00000000-0000-4000-8000-000000000000').expect(404);
    await as(ana, ctx.http().put('/api/wishlist/not-an-id')).expect(400);
  });

  it('drops a product that left the shop from the list, and brings it back when it returns', async () => {
    const id = await createProduct();
    await save(ana, id).expect(204);
    const current = (await asAdmin(ctx.http().get(`/api/admin/products/${id}`)).expect(200)).body;
    const body = (published: boolean) => ({
      name: current.name,
      published,
      variants: current.variants.map((v: Record<string, unknown>) => ({
        id: v.id, name: v.name, sku: v.sku, stock: v.stock, price: v.price, discount: v.discount, tax: v.tax, image: v.image, active: v.active,
      })),
    });

    await asAdmin(ctx.http().put(`/api/admin/products/${id}`)).send(body(false)).expect(200);
    expect((await saved(ana)).map((product) => product.id)).not.toContain(id);

    await asAdmin(ctx.http().put(`/api/admin/products/${id}`)).send(body(true)).expect(200);
    expect((await saved(ana)).map((product) => product.id)).toContain(id);
  });

  it('does not list a product that was retired', async () => {
    const id = await createProduct();
    await save(ana, id).expect(204);

    await asAdmin(ctx.http().delete(`/api/admin/products/${id}`)).expect(204);

    expect((await saved(ana)).map((product) => product.id)).not.toContain(id);
  });
});
