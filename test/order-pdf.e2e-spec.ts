import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, shipping, uniqueName } from './support/test-app.js';

interface ApiOrder {
  id: string;
  number: string;
  createdAt: string;
  customerId: string;
}

describe('Order PDF', () => {
  let ctx: TestContext;
  let admin: string;
  let storageRoot: string;

  const asAdmin = (req: import('supertest').Test) => req.set('authorization', `Bearer ${admin}`);
  const binary = (req: import('supertest').Test) =>
    req.buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });

  const pdfPathOf = (order: ApiOrder) => {
    const created = new Date(order.createdAt);
    const month = String(created.getUTCMonth() + 1).padStart(2, '0');
    return resolve(storageRoot, `invoices/${created.getUTCFullYear()}/${month}/${order.number}.pdf`);
  };

  const sha = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

  const createVariant = async (stock = 10, price = 40) => {
    const sku = uniqueName('PDF').toUpperCase();
    const { body } = await asAdmin(ctx.http().post('/api/admin/products'))
      .send({
        name: `PDF ${sku}`,
        published: true,
        variants: [{ name: `PDF ${sku}`, sku, stock, price, tax: 10, image: 'https://cdn.example.com/img.webp' }],
      })
      .expect(201);
    return body.variants[0].id as string;
  };

  const placeOrder = async (variantId: string, token?: string): Promise<ApiOrder> => {
    const request = ctx.http().post('/api/checkout/orders');
    if (token) request.set('authorization', `Bearer ${token}`);
    const { body } = await request
      .send({ items: [{ variantId, quantity: 2 }], shipping: { ...shipping, firstName: 'Zoë' }, contactChannel: 'whatsapp' })
      .expect(201);
    return body;
  };

  const register = async () => {
    const { body } = await ctx.http().post('/api/auth/register').send({ username: uniqueName('pdfbuyer'), password: 'secret-pass-1' });
    return body.accessToken as string;
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    storageRoot = resolve(process.cwd(), ctx.app.get(ConfigService).get<string>('STORAGE_DIR') as string);
    admin = (await ctx.http().post('/api/auth/login').send({ username: 'admin', password: 'admin123' })).body.accessToken;
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('is written to the disk when a storefront order is created', async () => {
    const order = await placeOrder(await createVariant());

    const path = pdfPathOf(order);
    expect(existsSync(path)).toBe(true);
    const stored = readFileSync(path);
    expect(stored.subarray(0, 5).toString()).toBe('%PDF-');
    expect(stored.length).toBeGreaterThan(1000);
  });

  it('can be downloaded, and is the very file stored on the disk', async () => {
    const order = await placeOrder(await createVariant());

    const response = await binary(ctx.http().get(`/api/checkout/orders/${order.id}/pdf`));

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('application/pdf');
    expect(response.headers['content-disposition']).toBe(`attachment; filename="${order.number}.pdf"`);
    expect((response.body as Buffer).equals(readFileSync(pdfPathOf(order)))).toBe(true);
  });

  it('follows the same privacy rules as the order itself', async () => {
    const owner = await register();
    const stranger = await register();
    const order = await placeOrder(await createVariant(), owner);
    const url = `/api/checkout/orders/${order.id}/pdf`;

    await ctx.http().get(url).expect(404);
    await ctx.http().get(url).set('authorization', `Bearer ${stranger}`).expect(404);
    await ctx.http().get(url).set('authorization', `Bearer ${owner}`).expect(200);
    await asAdmin(ctx.http().get(url)).expect(200);

    await ctx.http().get(`/api/admin/orders/${order.id}/pdf`).set('authorization', `Bearer ${owner}`).expect(403);
    await ctx.http().get(`/api/admin/orders/${order.id}/pdf`).expect(401);
    await asAdmin(ctx.http().get(`/api/admin/orders/${order.id}/pdf`)).expect(200);
  });

  it('is created for PayPal orders too', async () => {
    const variantId = await createVariant();
    const created = await ctx.http().post('/api/checkout/paypal/orders').send({ items: [{ variantId, quantity: 1 }], shipping }).expect(201);
    const order: ApiOrder = (await ctx.http().post(`/api/checkout/paypal/orders/${created.body.providerOrderId}/capture`).expect(200)).body;

    expect(existsSync(pdfPathOf(order))).toBe(true);
  });

  it('is created for orders made in the back office and refreshed when they are edited', async () => {
    const variantId = await createVariant(10, 100);
    const customers = await asAdmin(ctx.http().get('/api/admin/customers/all')).expect(200);
    const customerId = customers.body[0].id as string;

    const created: ApiOrder = (
      await asAdmin(ctx.http().post('/api/admin/orders')).send({ customerId, status: 'pending', items: [{ variantId, quantity: 1 }] }).expect(201)
    ).body;
    const path = pdfPathOf(created);
    expect(existsSync(path)).toBe(true);
    const before = sha(path);

    await asAdmin(ctx.http().put(`/api/admin/orders/${created.id}`))
      .send({ customerId, status: 'shipped', items: [{ variantId, quantity: 3 }] })
      .expect(200);

    expect(existsSync(path)).toBe(true);
    expect(sha(path)).not.toBe(before);
  });

  it('is rebuilt on demand when the file is missing, including for orders created before PDFs existed', async () => {
    const order = await placeOrder(await createVariant());
    rmSync(pdfPathOf(order));

    const response = await binary(ctx.http().get(`/api/checkout/orders/${order.id}/pdf`));
    expect(response.status).toBe(200);
    expect((response.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    expect(existsSync(pdfPathOf(order))).toBe(true);

    const seeded = (await asAdmin(ctx.http().get('/api/admin/orders?pageSize=1&page=6')).expect(200)).body.items[0];
    const lazy = await binary(asAdmin(ctx.http().get(`/api/admin/orders/${seeded.id}/pdf`)));
    expect(lazy.status).toBe(200);
    expect((lazy.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('returns 404 for an order that does not exist', async () => {
    await ctx.http().get('/api/checkout/orders/6f1c7c7e-1b5c-4f7a-9d1e-0a8d0c4f9a11/pdf').expect(404);
    await asAdmin(ctx.http().get('/api/admin/orders/6f1c7c7e-1b5c-4f7a-9d1e-0a8d0c4f9a11/pdf')).expect(404);
  });
});
