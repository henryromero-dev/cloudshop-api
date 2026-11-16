import sharp from 'sharp';
import { OrderUnreadDigestService } from '../src/modules/orders/application/order-unread-digest.service.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TestContext, createTestApp, shipping, uniqueName } from './support/test-app.js';

interface Customer {
  token: string;
  id: string;
}

describe('Order chat', () => {
  let ctx: TestContext;
  let admin: string;
  let variantId: string;
  let owner: Customer;
  let stranger: Customer;
  let order: { id: string; customerId: string };
  let guestOrder: { id: string };

  const bearer = (token: string) => `Bearer ${token}`;
  const asAdmin = (req: import('supertest').Test) => req.set('authorization', bearer(admin));
  const as = (customer: Customer, req: import('supertest').Test) => req.set('authorization', bearer(customer.token));

  const register = async (): Promise<Customer> => {
    const username = uniqueName('chat');
    const { body } = await ctx
      .http()
      .post('/api/auth/register')
      .send({ username, password: 'secret-pass-1', email: `${username}@example.com` })
      .expect(201);
    return { token: body.accessToken as string, id: body.user.id as string };
  };

  const placeOrder = async (customer?: Customer) => {
    const request = ctx.http().post('/api/checkout/orders');
    if (customer) request.set('authorization', bearer(customer.token));
    const { body } = await request
      .send({ items: [{ variantId, quantity: 1 }], shipping, contactChannel: 'email' })
      .expect(201);
    return body as { id: string; customerId: string };
  };

  const messages = (customer: Customer, orderId = order.id) =>
    as(customer, ctx.http().get(`/api/orders/${orderId}/messages`));
  const adminMessages = (orderId = order.id) => asAdmin(ctx.http().get(`/api/admin/orders/${orderId}/messages`));
  const customerSays = (text: string, orderId = order.id, customer = owner) =>
    as(customer, ctx.http().post(`/api/orders/${orderId}/messages`)).field('body', text);
  const adminSays = (text: string, orderId = order.id) =>
    asAdmin(ctx.http().post(`/api/admin/orders/${orderId}/messages`)).field('body', text);

  const png = () => sharp({ create: { width: 8, height: 8, channels: 3, background: '#e6177e' } }).png().toBuffer();

  beforeAll(async () => {
    ctx = await createTestApp();
    const login = await ctx.http().post('/api/auth/login').send({ username: 'admin', password: 'admin123' });
    admin = login.body.accessToken;

    const sku = uniqueName('CH').toUpperCase();
    const product = await asAdmin(ctx.http().post('/api/admin/products'))
      .send({
        name: `Chat ${sku}`,
        published: true,
        variants: [{ name: `Chat ${sku}`, sku, stock: 50, price: 20, discount: 0, tax: 0, image: 'https://cdn.example.com/img.webp' }],
      })
      .expect(201);
    variantId = product.body.variants[0].id;

    owner = await register();
    stranger = await register();
    order = await placeOrder(owner);
    guestOrder = await placeOrder();
  });
  afterAll(async () => {
    ctx.mailer.reset();
    await asAdmin(ctx.http().put('/api/admin/settings')).send({ orderNotificationEmail: null });
    await ctx.app.close();
  });

  it('asks for a session, and keeps the back office routes for admins', async () => {
    await ctx.http().get(`/api/orders/${order.id}/messages`).expect(401);
    await ctx.http().post(`/api/orders/${order.id}/messages`).field('body', 'hi').expect(401);
    await ctx.http().get('/api/orders/mine/unread-messages').expect(401);

    await as(owner, ctx.http().get(`/api/admin/orders/${order.id}/messages`)).expect(403);
    await as(owner, ctx.http().post(`/api/admin/orders/${order.id}/messages`)).field('body', 'hi').expect(403);
    await as(owner, ctx.http().get('/api/admin/messages/inbox')).expect(403);
    await as(owner, ctx.http().get('/api/admin/messages/unread')).expect(403);
  });

  it('starts empty and open for the owner of a signed-in order', async () => {
    const { body } = await messages(owner).expect(200);
    expect(body).toEqual({ open: true, messages: [] });
  });

  it('lets customer and store talk, each seeing the other side', async () => {
    const sent = await customerSays('  Hola, ¿cuándo lo envían?  ').expect(201);
    expect(sent.body).toMatchObject({
      sender: 'customer',
      body: 'Hola, ¿cuándo lo envían?',
      hasAttachment: false,
      readAt: null,
    });
    expect(sent.body.attachmentKey).toBeUndefined();

    const reply = await adminSays('Mañana mismo').expect(201);
    expect(reply.body.sender).toBe('admin');

    const asCustomer = (await messages(owner).expect(200)).body;
    const asStore = (await adminMessages().expect(200)).body;
    expect(asCustomer.messages.map((message: { sender: string; body: string }) => [message.sender, message.body])).toEqual([
      ['customer', 'Hola, ¿cuándo lo envían?'],
      ['admin', 'Mañana mismo'],
    ]);
    expect(asStore.messages).toHaveLength(2);
  });

  describe('unread counts and read receipts', () => {
    it('counts what the other side has not read, and clears it once they do', async () => {
      const thread = async () => {
        const { body } = await asAdmin(ctx.http().get('/api/admin/messages/inbox?pageSize=100')).expect(200);
        return (body.items as { orderId: string; unread: number; lastMessage: { sender: string; body: string } }[]).find(
          (item) => item.orderId === order.id,
        );
      };
      const mine = async () => {
        const { body } = await as(owner, ctx.http().get('/api/orders/mine/unread-messages')).expect(200);
        return (body as { orderId: string; count: number }[]).find((item) => item.orderId === order.id)?.count ?? 0;
      };

      expect(await mine()).toBe(1);
      expect((await thread())?.unread).toBe(1);
      expect((await thread())?.lastMessage).toMatchObject({ sender: 'admin', body: 'Mañana mismo' });
      const before = (await asAdmin(ctx.http().get('/api/admin/messages/unread')).expect(200)).body.threads as number;
      expect(before).toBeGreaterThanOrEqual(1);

      expect((await as(owner, ctx.http().post(`/api/orders/${order.id}/messages/read`)).expect(200)).body).toEqual({ read: 1 });
      expect(await mine()).toBe(0);
      const seen = (await adminMessages().expect(200)).body.messages;
      expect(seen.find((message: { sender: string }) => message.sender === 'admin').readAt).not.toBeNull();
      expect(seen.find((message: { sender: string }) => message.sender === 'customer').readAt).toBeNull();

      expect((await asAdmin(ctx.http().post(`/api/admin/orders/${order.id}/messages/read`)).expect(200)).body).toEqual({ read: 1 });
      expect((await thread())?.unread).toBe(0);
      const after = (await asAdmin(ctx.http().get('/api/admin/messages/unread')).expect(200)).body.threads as number;
      expect(after).toBe(before - 1);
      expect((await as(owner, ctx.http().post(`/api/orders/${order.id}/messages/read`)).expect(200)).body).toEqual({ read: 0 });
    });
  });

  describe('who can see a conversation', () => {
    it("does not reveal someone else's order, or a guest order, to a customer", async () => {
      await messages(stranger).expect(404);
      await customerSays('hola', order.id, stranger).expect(404);
      await as(stranger, ctx.http().post(`/api/orders/${order.id}/messages/read`)).expect(404);
      await messages(owner, guestOrder.id).expect(404);
      await customerSays('hola', guestOrder.id).expect(404);
      await messages(owner, '5d7e4a3c-0000-4000-8000-000000000000').expect(404);
      await ctx.http().get('/api/orders/not-a-uuid/messages').set('authorization', bearer(owner.token)).expect(400);
    });

    it('has no chat for a guest order, even from the back office', async () => {
      expect((await adminMessages(guestOrder.id).expect(200)).body).toEqual({ open: false, messages: [] });
      expect((await adminSays('hola', guestOrder.id).expect(422)).body.code).toBe('chat_unavailable');
    });
  });

  describe('what can be sent', () => {
    it('needs a message or a picture, and refuses a message that is too long', async () => {
      expect((await customerSays('   ').expect(422)).body.code).toBe('message_empty');
      await as(owner, ctx.http().post(`/api/orders/${order.id}/messages`)).expect(422);
      await customerSays('x'.repeat(2001)).expect(400);
      await customerSays('x'.repeat(2000)).expect(201);
    });

    it('refuses a file that is not a picture, and does not keep it', async () => {
      const response = await as(owner, ctx.http().post(`/api/orders/${order.id}/messages`))
        .attach('image', Buffer.from('this is not an image'), { filename: 'receipt.png', contentType: 'image/png' })
        .expect(415);
      expect(response.body.statusCode).toBe(415);
    });

    it('refuses fields it does not know', async () => {
      await customerSays('hola').field('sender', 'admin').expect(400);
    });
  });

  describe('pictures', () => {
    it('are kept private: only the owner of the order and the store can open them', async () => {
      const sent = await as(owner, ctx.http().post(`/api/orders/${order.id}/messages`))
        .field('body', 'Aquí está el comprobante')
        .attach('image', await png(), { filename: 'comprobante.png', contentType: 'image/png' })
        .expect(201);
      expect(sent.body).toMatchObject({ hasAttachment: true, body: 'Aquí está el comprobante' });
      const url = `/api/orders/${order.id}/messages/${sent.body.id}/image`;

      const asOwner = await as(owner, ctx.http().get(url)).expect(200);
      expect(asOwner.headers['content-type']).toBe('image/webp');
      expect(asOwner.headers['cache-control']).toBe('private, no-store');
      await asAdmin(ctx.http().get(`/api/admin/orders/${order.id}/messages/${sent.body.id}/image`)).expect(200);

      await ctx.http().get(url).expect(401);
      await as(stranger, ctx.http().get(url)).expect(404);
    });

    it('can be sent on their own, with no text, by either side', async () => {
      const mine = await as(owner, ctx.http().post(`/api/orders/${order.id}/messages`))
        .attach('image', await png(), { filename: 'foto.png', contentType: 'image/png' })
        .expect(201);
      expect(mine.body).toMatchObject({ body: '', hasAttachment: true });

      const theirs = await asAdmin(ctx.http().post(`/api/admin/orders/${order.id}/messages`))
        .attach('image', await png(), { filename: 'guia.png', contentType: 'image/png' })
        .expect(201);
      expect(theirs.body).toMatchObject({ sender: 'admin', hasAttachment: true });
    });

    it('answer 404 for a message without a picture, or from another order', async () => {
      const plain = await customerSays('solo texto').expect(201);
      await as(owner, ctx.http().get(`/api/orders/${order.id}/messages/${plain.body.id}/image`)).expect(404);

      const otherOrder = await placeOrder(stranger);
      const theirs = await as(stranger, ctx.http().post(`/api/orders/${otherOrder.id}/messages`))
        .attach('image', await png(), { filename: 'x.png', contentType: 'image/png' })
        .expect(201);
      await as(owner, ctx.http().get(`/api/orders/${order.id}/messages/${theirs.body.id}/image`)).expect(404);
    });
  });

  describe('emails', () => {
    it('tell the customer about the store, without one email per line, and do not tell the owner line by line', async () => {
      const chatOrder = await placeOrder(owner);
      ctx.mailer.reset();
      ctx.mailer.enabled = true;
      await asAdmin(ctx.http().put('/api/admin/settings')).send({ orderNotificationEmail: 'owner@example.com' }).expect(200);

      await customerSays('Primera pregunta', chatOrder.id).expect(201);
      await customerSays('Segunda, enseguida', chatOrder.id).expect(201);
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(ctx.mailer.sent).toHaveLength(0);

      await adminSays('Te respondo', chatOrder.id).expect(201);
      await vi.waitFor(() => expect(ctx.mailer.sent).toHaveLength(1));
      expect(ctx.mailer.sent[0].to).toEqual([shipping.email]);
      expect(ctx.mailer.sent[0].subject).toContain('new reply on your order');
      expect(ctx.mailer.sent[0].text).toContain(`/orders/${chatOrder.id}`);
    });

    it('tell the owner, in one email every few hours, that messages are waiting', async () => {
      const waitingOrder = await placeOrder(owner);
      await customerSays('Sigo esperando', waitingOrder.id).expect(201);
      ctx.mailer.reset();
      ctx.mailer.enabled = true;
      await asAdmin(ctx.http().put('/api/admin/settings')).send({ orderNotificationEmail: 'owner@example.com, partner@example.com' }).expect(200);
      const digest = ctx.app.get(OrderUnreadDigestService);
      const start = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);

      expect(await digest.tryNotify(start)).toBe(true);

      expect(ctx.mailer.sent).toHaveLength(1);
      expect(ctx.mailer.sent[0].to).toEqual(['owner@example.com', 'partner@example.com']);
      expect(ctx.mailer.sent[0].subject).toMatch(/unread messages? waiting/);
      expect(ctx.mailer.sent[0].text).toContain(`/backoffice/order/${waitingOrder.id}#chat`);
      expect(await digest.tryNotify(new Date(start.getTime() + 3 * 60 * 60 * 1000))).toBe(false);
      expect(await digest.tryNotify(new Date(start.getTime() + 4 * 60 * 60 * 1000))).toBe(true);
      expect(ctx.mailer.sent).toHaveLength(2);

      await asAdmin(ctx.http().post(`/api/admin/orders/${waitingOrder.id}/messages/read`)).expect(200);
      await asAdmin(ctx.http().get('/api/admin/messages/unread')).expect(200);
    });

    it('never get in the way of a message when the provider fails', async () => {
      ctx.mailer.reset();
      ctx.mailer.enabled = true;
      ctx.mailer.failure = new Error('provider down');
      await customerSays('Aunque falle el correo').expect(201);
    });
  });

  describe('when the order is delivered or cancelled', () => {
    it('keeps the history readable, notes the change in it, and stops accepting messages', async () => {
      const closing = await placeOrder(owner);
      await customerSays('Antes de cancelar', closing.id).expect(201);

      await asAdmin(ctx.http().put(`/api/admin/orders/${closing.id}`))
        .send({ customerId: closing.customerId, status: 'cancelled', items: [{ variantId, quantity: 1 }] })
        .expect(200);

      const { body } = await messages(owner, closing.id).expect(200);
      expect(body.open).toBe(false);
      expect(body.messages.map((message: { sender: string; body: string }) => [message.sender, message.body])).toEqual([
        ['customer', 'Antes de cancelar'],
        ['system', 'cancelled'],
      ]);

      expect((await customerSays('¿Hola?', closing.id).expect(422)).body.code).toBe('chat_closed');
      expect((await adminSays('Lo sentimos', closing.id).expect(422)).body.code).toBe('chat_closed');
      expect((await adminMessages(closing.id).expect(200)).body.open).toBe(false);
    });

    it('notes each step of an open order, so the chat doubles as its follow-up', async () => {
      const following = await placeOrder(owner);
      for (const status of ['paid', 'shipped']) {
        await asAdmin(ctx.http().put(`/api/admin/orders/${following.id}`))
          .send({ customerId: following.customerId, status, items: [{ variantId, quantity: 1 }] })
          .expect(200);
      }

      const { body } = await messages(owner, following.id).expect(200);
      expect(body.open).toBe(true);
      expect(body.messages.map((message: { sender: string; body: string }) => [message.sender, message.body])).toEqual([
        ['system', 'paid'],
        ['system', 'shipped'],
      ]);
      const unread = await as(owner, ctx.http().get('/api/orders/mine/unread-messages')).expect(200);
      expect((unread.body as { orderId: string }[]).some((item) => item.orderId === following.id)).toBe(false);
      const inbox = await asAdmin(ctx.http().get('/api/admin/messages/inbox?pageSize=100')).expect(200);
      expect((inbox.body.items as { orderId: string }[]).some((item) => item.orderId === following.id)).toBe(false);
    });

    it('leaves nothing in the chat of a guest order', async () => {
      const guest = await placeOrder();
      await asAdmin(ctx.http().put(`/api/admin/orders/${guest.id}`))
        .send({ customerId: guest.customerId, status: 'paid', items: [{ variantId, quantity: 1 }] })
        .expect(200);
      expect((await adminMessages(guest.id).expect(200)).body.messages).toEqual([]);
    });
  });

  describe('in the orders list of the back office', () => {
    const rowOf = async (orderId: string) => {
      const { body } = await asAdmin(ctx.http().get('/api/admin/orders?pageSize=100')).expect(200);
      return (body.items as { id: string; hasAccount: boolean; unreadMessages: number }[]).find((item) => item.id === orderId);
    };

    it('says which orders have a chat, and how many customer messages wait for an answer', async () => {
      const waiting = (await adminMessages().expect(200)).body.messages.filter(
        (message: { sender: string; readAt: string | null }) => message.sender === 'customer' && message.readAt === null,
      ).length;
      expect(waiting).toBeGreaterThan(0);

      expect(await rowOf(order.id)).toMatchObject({ hasAccount: true, unreadMessages: waiting });
      expect(await rowOf(guestOrder.id)).toMatchObject({ hasAccount: false, unreadMessages: 0 });

      await asAdmin(ctx.http().post(`/api/admin/orders/${order.id}/messages/read`)).expect(200);
      expect(await rowOf(order.id)).toMatchObject({ hasAccount: true, unreadMessages: 0 });
    });
  });
});
