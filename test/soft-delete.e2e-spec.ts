import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, shipping, uniqueName } from './support/test-app.js';

interface ApiVariant {
  id: string;
  sku: string;
  price: number;
}

describe('Soft delete', () => {
  let ctx: TestContext;
  let admin: string;

  const asAdmin = (req: import('supertest').Test) => req.set('authorization', `Bearer ${admin}`);

  const variantBody = (suffix: string, price: number) => ({
    name: `Soft ${suffix}`,
    sku: `${uniqueName('SD').toUpperCase()}-${suffix}`,
    stock: 20,
    price,
    discount: 0,
    tax: 10,
    image: 'https://cdn.example.com/img.webp',
  });

  /** A published product with two variants, plus an order that bought both. */
  const productWithOrder = async () => {
    const created = await asAdmin(ctx.http().post('/api/admin/products'))
      .send({ name: uniqueName('Soft tee'), published: true, variants: [variantBody('A', 40), variantBody('B', 60)] })
      .expect(201);
    const [first, second] = created.body.variants as ApiVariant[];

    const placed = await ctx
      .http()
      .post('/api/checkout/orders')
      .send({
        items: [
          { variantId: first.id, quantity: 1 },
          { variantId: second.id, quantity: 2 },
        ],
        shipping,
        contactChannel: 'email',
      })
      .expect(201);
    return { product: created.body, first, second, order: placed.body };
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    const login = await ctx.http().post('/api/auth/login').send({ username: 'admin', password: 'admin123' });
    admin = login.body.accessToken;
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('does not offer any way to delete an order', async () => {
    const { order } = await productWithOrder();

    await asAdmin(ctx.http().delete(`/api/admin/orders/${order.id}`)).expect(404);
    await asAdmin(ctx.http().get(`/api/admin/orders/${order.id}`)).expect(200);
  });

  it('retires a variant removed from a product without touching the orders that bought it', async () => {
    const { product, first, second, order } = await productWithOrder();
    const body = { name: product.name, published: true };

    const updated = await asAdmin(ctx.http().put(`/api/admin/products/${product.id}`))
      .send({ ...body, variants: [{ ...variantBody('A', 40), id: first.id, sku: first.sku }] })
      .expect(200);
    expect(updated.body.variants.map((variant: ApiVariant) => variant.id)).toEqual([first.id]);

    // Sold items keep their link to the retired variant and their original snapshot.
    const kept = await asAdmin(ctx.http().get(`/api/admin/orders/${order.id}`)).expect(200);
    const line = kept.body.items.find((item: { variantId: string | null }) => item.variantId === second.id);
    expect(line).toMatchObject({ price: 66, quantity: 2, sku: second.sku });

    // It can no longer be sold, found in the order picker or reached from the shop.
    await ctx.http().post('/api/checkout/quote').send({ items: [{ variantId: second.id, quantity: 1 }] }).expect(422);
    const options = await asAdmin(ctx.http().get(`/api/admin/variants/options?query=${encodeURIComponent(second.sku)}`));
    expect(JSON.stringify(options.body)).not.toContain(second.id);

    // Its SKU becomes available again.
    await asAdmin(ctx.http().put(`/api/admin/products/${product.id}`))
      .send({
        ...body,
        variants: [
          { ...variantBody('A', 40), id: first.id, sku: first.sku },
          { ...variantBody('C', 70), sku: second.sku },
        ],
      })
      .expect(200);
  });

  it('retires a product and its variants but keeps every order intact', async () => {
    const { product, first, order } = await productWithOrder();

    await asAdmin(ctx.http().delete(`/api/admin/products/${product.id}`)).expect(204);

    await asAdmin(ctx.http().get(`/api/admin/products/${product.id}`)).expect(404);
    await ctx.http().get(`/api/products/${product.id}`).expect(404);
    await asAdmin(ctx.http().delete(`/api/admin/products/${product.id}`)).expect(404);
    await ctx.http().post('/api/checkout/quote').send({ items: [{ variantId: first.id, quantity: 1 }] }).expect(422);

    const shop = await ctx.http().get('/api/products?pageSize=100').expect(200);
    expect(JSON.stringify(shop.body)).not.toContain(product.id);
    const list = await asAdmin(ctx.http().get('/api/admin/products?pageSize=100')).expect(200);
    expect(JSON.stringify(list.body)).not.toContain(product.id);

    const kept = await asAdmin(ctx.http().get(`/api/admin/orders/${order.id}`)).expect(200);
    expect(kept.body.items).toHaveLength(2);
    expect(kept.body.total).toBe(order.total);
    await asAdmin(ctx.http().get(`/api/admin/orders/${order.id}/pdf`)).expect(200);

    // An admin can still edit the order: sold items keep the price they were sold at.
    const edited = await asAdmin(ctx.http().put(`/api/admin/orders/${order.id}`))
      .send({
        customerId: kept.body.customerId,
        status: 'shipped',
        items: kept.body.items.map((item: { variantId: string; quantity: number }) => ({
          variantId: item.variantId,
          quantity: item.quantity,
        })),
      })
      .expect(200);
    expect(edited.body.status).toBe('shipped');
    expect(edited.body.items.map((item: { price: number }) => item.price).sort()).toEqual([44, 66]);
  });

  it('retires a category and frees its code', async () => {
    const code = uniqueName('sd').slice(0, 28);
    const category = await asAdmin(ctx.http().post('/api/admin/categories')).send({ name: 'Soft cat', code }).expect(201);
    const product = await asAdmin(ctx.http().post('/api/admin/products'))
      .send({ name: uniqueName('Cat tee'), categoryIds: [category.body.id], variants: [variantBody('A', 10)] })
      .expect(201);
    expect(product.body.categoryIds).toEqual([category.body.id]);

    await asAdmin(ctx.http().delete(`/api/admin/categories/${category.body.id}`)).expect(204);

    await asAdmin(ctx.http().get(`/api/admin/categories/${category.body.id}`)).expect(404);
    const all = await ctx.http().get('/api/categories').expect(200);
    expect(JSON.stringify(all.body)).not.toContain(category.body.id);
    const reloaded = await asAdmin(ctx.http().get(`/api/admin/products/${product.body.id}`)).expect(200);
    expect(reloaded.body.categoryIds).toEqual([]);

    await asAdmin(ctx.http().post('/api/admin/categories')).send({ name: 'Again', code }).expect(201);
  });

  it('retires a customer, keeps their orders editable and frees the email', async () => {
    const email = `${uniqueName('soft')}@example.com`;
    const customer = await asAdmin(ctx.http().post('/api/admin/customers'))
      .send({ firstName: 'Sofi', lastName: 'Deleted', email, documentId: 'V12345678' })
      .expect(201);
    const { first } = await productWithOrder();
    const order = await asAdmin(ctx.http().post('/api/admin/orders'))
      .send({ customerId: customer.body.id, status: 'pending', items: [{ variantId: first.id, quantity: 1 }] })
      .expect(201);

    await asAdmin(ctx.http().delete(`/api/admin/customers/${customer.body.id}`)).expect(204);

    await asAdmin(ctx.http().get(`/api/admin/customers/${customer.body.id}`)).expect(404);
    const all = await asAdmin(ctx.http().get('/api/admin/customers/all')).expect(200);
    expect(JSON.stringify(all.body)).not.toContain(customer.body.id);

    const kept = await asAdmin(ctx.http().get(`/api/admin/orders/${order.body.id}`)).expect(200);
    expect(kept.body.customerId).toBe(customer.body.id);
    const listed = await asAdmin(ctx.http().get('/api/admin/orders?pageSize=100')).expect(200);
    expect(listed.body.items.find((item: { id: string }) => item.id === order.body.id).customerName).toBe('Sofi Deleted');

    // The order can still be moved forward without reassigning the customer.
    await asAdmin(ctx.http().put(`/api/admin/orders/${order.body.id}`))
      .send({ customerId: customer.body.id, status: 'paid', items: [{ variantId: first.id, quantity: 1 }] })
      .expect(200);
    // …but a retired customer cannot be assigned to another order.
    const other = await asAdmin(ctx.http().post('/api/admin/orders'))
      .send({ customerId: customer.body.id, status: 'pending', items: [{ variantId: first.id, quantity: 1 }] });
    expect(other.status).toBe(422);

    await asAdmin(ctx.http().post('/api/admin/customers')).send({ firstName: 'Sofi', lastName: 'Again', email, documentId: 'V12345678' }).expect(201);
  });
});
