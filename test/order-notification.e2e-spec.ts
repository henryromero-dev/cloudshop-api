import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MailDeliveryError } from '../src/common/errors/domain.errors.js';
import { TestContext, createTestApp, shipping, uniqueName } from './support/test-app.js';

describe('Order notification email', () => {
  let ctx: TestContext;
  let admin: string;

  const asAdmin = (req: import('supertest').Test) => req.set('authorization', `Bearer ${admin}`);

  const setOwnerEmail = (orderNotificationEmail: string | null) =>
    asAdmin(ctx.http().put('/api/admin/settings')).send({ orderNotificationEmail }).expect(200);

  const createVariant = async (): Promise<string> => {
    const sku = uniqueName('NT').toUpperCase();
    const { body } = await asAdmin(ctx.http().post('/api/admin/products'))
      .send({
        name: `Notify ${sku}`,
        published: true,
        variants: [{ name: `Notify ${sku}`, sku, stock: 50, price: 30, discount: 0, tax: 0, image: 'https://cdn.example.com/img.webp' }],
      })
      .expect(201);
    return body.variants[0].id;
  };

  const placeOrder = (variantId: string, customer = shipping) =>
    ctx.http().post('/api/checkout/orders').send({ items: [{ variantId, quantity: 2 }], shipping: customer, contactChannel: 'whatsapp' });

  beforeAll(async () => {
    ctx = await createTestApp();
    const login = await ctx.http().post('/api/auth/login').send({ username: 'admin', password: 'admin123' });
    admin = login.body.accessToken;
  });
  afterEach(async () => {
    ctx.mailer.reset();
    await setOwnerEmail(null);
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('emails the owner when a storefront order is placed', async () => {
    ctx.mailer.enabled = true;
    await setOwnerEmail('owner@example.com');
    const variantId = await createVariant();

    const { body } = await placeOrder(variantId).expect(201);

    await vi.waitFor(() => expect(ctx.mailer.sent).toHaveLength(1));
    const [mail] = ctx.mailer.sent;
    expect(mail.to).toEqual(['owner@example.com']);
    expect(mail.subject).toContain(body.number);
    expect(mail.subject).toContain('payment pending');
    expect(mail.text).toContain(`/backoffice/order/${body.id}`);
    expect(mail.text).toContain('via whatsapp');
  });

  it('sends nothing when the owner has not set an address, or no provider is configured', async () => {
    const variantId = await createVariant();

    ctx.mailer.enabled = true;
    await placeOrder(variantId).expect(201);

    ctx.mailer.enabled = false;
    await setOwnerEmail('owner@example.com');
    await placeOrder(variantId).expect(201);

    // Give a stray fire-and-forget send the chance to show itself before asserting there was none.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(ctx.mailer.sent).toHaveLength(0);
  });

  it('still creates the order when the mail provider fails', async () => {
    ctx.mailer.enabled = true;
    ctx.mailer.failure = new MailDeliveryError('Brevo refused the email (401)');
    await setOwnerEmail('owner@example.com');
    const variantId = await createVariant();

    const { body } = await placeOrder(variantId).expect(201);

    expect(body.number).toEqual(expect.any(String));
    await asAdmin(ctx.http().get(`/api/admin/orders/${body.id}`)).expect(200);
  });

  it('does not email for an order the admin creates by hand', async () => {
    ctx.mailer.enabled = true;
    await setOwnerEmail('owner@example.com');
    const variantId = await createVariant();
    const { body: customers } = await asAdmin(ctx.http().get('/api/admin/customers?pageSize=1')).expect(200);

    await asAdmin(ctx.http().post('/api/admin/orders'))
      .send({ customerId: customers.items[0].id, status: 'pending', items: [{ variantId, quantity: 1, discount: 0, tax: 0 }] })
      .expect(201);

    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(ctx.mailer.sent).toHaveLength(0);
  });
});
