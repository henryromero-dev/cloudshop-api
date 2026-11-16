import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, shipping, uniqueName } from './support/test-app.js';

interface Customer {
  token: string;
  id: string;
}

describe('Reviews and receipt of an order', () => {
  let ctx: TestContext;
  let admin: string;
  let productId: string;
  let otherProductId: string;
  let variantId: string;
  let otherVariantId: string;
  let buyer: Customer;
  let stranger: Customer;

  const bearer = (token: string) => `Bearer ${token}`;
  const asAdmin = (req: import('supertest').Test) => req.set('authorization', bearer(admin));
  const as = (customer: Customer, req: import('supertest').Test) => req.set('authorization', bearer(customer.token));

  const register = async (): Promise<Customer> => {
    const username = uniqueName('rev');
    const { body } = await ctx
      .http()
      .post('/api/auth/register')
      .send({ username, password: 'secret-pass-1', email: `${username}@example.com` })
      .expect(201);
    return { token: body.accessToken as string, id: body.user.id as string };
  };

  const createProduct = async (prefix: string) => {
    const sku = uniqueName(prefix).toUpperCase();
    const { body } = await asAdmin(ctx.http().post('/api/admin/products'))
      .send({
        name: `Review ${sku}`,
        published: true,
        variants: [{ name: `Review ${sku}`, sku, stock: 50, price: 20, discount: 0, tax: 0, image: 'https://cdn.example.com/img.webp' }],
      })
      .expect(201);
    return { productId: body.id as string, variantId: body.variants[0].id as string };
  };

  const placeOrder = async (customer: Customer | null, variant = variantId) => {
    const request = ctx.http().post('/api/checkout/orders');
    if (customer) request.set('authorization', bearer(customer.token));
    const { body } = await request
      .send({ items: [{ variantId: variant, quantity: 1 }], shipping: { ...shipping, firstName: 'Ana', lastName: 'López' }, contactChannel: 'email' })
      .expect(201);
    return body as { id: string; customerId: string };
  };

  const moveTo = (order: { id: string; customerId: string }, status: string, variant = variantId) =>
    asAdmin(ctx.http().put(`/api/admin/orders/${order.id}`)).send({
      customerId: order.customerId,
      status,
      items: [{ variantId: variant, quantity: 1 }],
    });

  const received = async (customer: Customer, variant = variantId) => {
    const order = await placeOrder(customer, variant);
    await moveTo(order, 'paid', variant).expect(200);
    await moveTo(order, 'shipped', variant).expect(200);
    await as(customer, ctx.http().post(`/api/orders/mine/${order.id}/received`)).expect(200);
    return order;
  };

  const receivedProduct = async (customer: Customer) => {
    const product = await createProduct('RF');
    await received(customer, product.variantId);
    return product;
  };

  const review = (customer: Customer, body: object, product = productId) =>
    as(customer, ctx.http().put(`/api/products/${product}/reviews/mine`)).send(body);
  const list = (product = productId) => ctx.http().get(`/api/products/${product}/reviews`);

  beforeAll(async () => {
    ctx = await createTestApp();
    const login = await ctx.http().post('/api/auth/login').send({ username: 'admin', password: 'admin123' });
    admin = login.body.accessToken;
    ({ productId, variantId } = await createProduct('RV'));
    ({ productId: otherProductId, variantId: otherVariantId } = await createProduct('RW'));
    buyer = await register();
    stranger = await register();
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  describe('marking an order as received', () => {
    it('needs a session', async () => {
      const order = await placeOrder(buyer);
      await ctx.http().post(`/api/orders/mine/${order.id}/received`).expect(401);
    });

    it('is only for an order that was shipped', async () => {
      const order = await placeOrder(buyer);

      const response = await as(buyer, ctx.http().post(`/api/orders/mine/${order.id}/received`)).expect(422);
      expect(response.body.code).toBe('order_not_shipped');
      await moveTo(order, 'paid').expect(200);
      await as(buyer, ctx.http().post(`/api/orders/mine/${order.id}/received`)).expect(422);
    });

    it('is only for the account that placed it', async () => {
      const order = await placeOrder(buyer);
      await moveTo(order, 'paid').expect(200);
      await moveTo(order, 'shipped').expect(200);

      await as(stranger, ctx.http().post(`/api/orders/mine/${order.id}/received`)).expect(404);
    });

    it('makes the order delivered, shows its product, and can be repeated without harm', async () => {
      const order = await received(buyer);

      const again = await as(buyer, ctx.http().post(`/api/orders/mine/${order.id}/received`)).expect(200);
      expect(again.body.status).toBe('delivered');

      const mine = await as(buyer, ctx.http().get('/api/orders/mine')).expect(200);
      const placed = (mine.body as { id: string; status: string; items: { productId: string }[] }[]).find((o) => o.id === order.id);
      expect(placed?.status).toBe('delivered');
      expect(placed?.items[0].productId).toBe(productId);
    });
  });

  describe('writing a review', () => {
    it('is public to read, even with nothing written yet', async () => {
      const { body } = await list(otherProductId).expect(200);

      expect(body.summary).toEqual({ average: 0, count: 0, distribution: [0, 0, 0, 0, 0] });
      expect(body.reviews.items).toEqual([]);
    });

    it('asks for a session to write or to see your own', async () => {
      await ctx.http().put(`/api/products/${productId}/reviews/mine`).send({ rating: 5 }).expect(401);
      await ctx.http().get(`/api/products/${productId}/reviews/mine`).expect(401);
    });

    it('is refused to someone who did not receive the product', async () => {
      const product = await createProduct('RN');
      const order = await placeOrder(buyer, product.variantId);
      await moveTo(order, 'paid', product.variantId).expect(200);
      await moveTo(order, 'shipped', product.variantId).expect(200);

      const mine = await as(buyer, ctx.http().get(`/api/products/${product.productId}/reviews/mine`)).expect(200);
      expect(mine.body).toEqual({ review: null, canReview: false });
      const response = await review(buyer, { rating: 5 }, product.productId).expect(422);
      expect(response.body.code).toBe('review_not_received');
    });

    it('is refused for a product that was received only in another order', async () => {
      const product = await receivedProduct(buyer);
      expect(product.productId).not.toBe(otherProductId);

      await review(buyer, { rating: 5 }, otherProductId).expect(422);
    });

    it('is published at once, with a short name, and moves the stars of the product', async () => {
      const product = await receivedProduct(buyer);

      const mine = await as(buyer, ctx.http().get(`/api/products/${product.productId}/reviews/mine`)).expect(200);
      expect(mine.body.canReview).toBe(true);

      const saved = await review(buyer, { rating: 4, title: '  Muy bien ', comment: 'Llegó rápido' }, product.productId).expect(200);
      expect(saved.body).toMatchObject({ rating: 4, title: 'Muy bien', comment: 'Llegó rápido', authorName: 'Ana L.', reply: null });
      expect(saved.body.userId).toBeUndefined();
      expect(saved.body.hiddenBy).toBeUndefined();

      const { body } = await list(product.productId).expect(200);
      expect(body.reviews.items.map((r: { id: string }) => r.id)).toEqual([saved.body.id]);
      expect(body.summary).toEqual({ average: 4, count: 1, distribution: [0, 0, 0, 1, 0] });

      const shown = await ctx.http().get(`/api/products/${product.productId}`).expect(200);
      expect(shown.body).toMatchObject({ ratingAverage: 4, ratingCount: 1 });
    });

    it('says which color and size was bought', async () => {
      const colors = (await ctx.http().get('/api/reference-data/colors').expect(200)).body as { id: string; name: string; hex: string }[];
      const sizes = (await ctx.http().get('/api/reference-data/sizes').expect(200)).body as { id: string; code: string }[];
      const sku = uniqueName('RC').toUpperCase();
      const { body: product } = await asAdmin(ctx.http().post('/api/admin/products'))
        .send({
          name: `Review ${sku}`,
          published: true,
          variants: [{ name: `Review ${sku}`, sku, stock: 50, price: 20, discount: 0, tax: 0, image: 'https://cdn.example.com/img.webp', colorId: colors[0].id, sizeId: sizes[0].id }],
        })
        .expect(201);
      await received(buyer, product.variants[0].id);

      const saved = await review(buyer, { rating: 5 }, product.id).expect(200);

      expect(saved.body.variants).toEqual([{ color: colors[0].name, colorHex: colors[0].hex, size: sizes[0].code }]);
      const shown = (await list(product.id).expect(200)).body.reviews.items[0];
      expect(shown.variants).toEqual(saved.body.variants);
    });

    it('has no variant to show when the product has no color or size', async () => {
      const product = await receivedProduct(buyer);

      const saved = await review(buyer, { rating: 5 }, product.productId).expect(200);

      expect(saved.body.variants).toEqual([]);
    });

    it('tells which products of an order were reviewed, for that customer only', async () => {
      const order = await received(buyer, otherVariantId);
      const reviewed = () => as(buyer, ctx.http().get(`/api/orders/${order.id}/reviews`));
      expect((await reviewed().expect(200)).body).toEqual({ productIds: [] });

      await review(buyer, { rating: 5 }, otherProductId).expect(200);

      expect((await reviewed().expect(200)).body).toEqual({ productIds: [otherProductId] });
      expect((await as(stranger, ctx.http().get(`/api/orders/${order.id}/reviews`)).expect(200)).body).toEqual({ productIds: [] });
      await ctx.http().get(`/api/orders/${order.id}/reviews`).expect(401);
    });

    it('lists only the reviews with some stars when asked, keeping the summary of all of them', async () => {
      const product = await createProduct('RS');
      for (const [customer, rating] of [[buyer, 5], [stranger, 2]] as [Customer, number][]) {
        await received(customer, product.variantId);
        await review(customer, { rating }, product.productId).expect(200);
      }

      const fives = (await ctx.http().get(`/api/products/${product.productId}/reviews?rating=5`).expect(200)).body;

      expect(fives.reviews.items.map((r: { rating: number }) => r.rating)).toEqual([5]);
      expect(fives.reviews.total).toBe(1);
      expect(fives.summary).toEqual({ average: 3.5, count: 2, distribution: [0, 1, 0, 0, 1] });
      for (const rating of ['0', '6', 'x', '2.5']) {
        await ctx.http().get(`/api/products/${product.productId}/reviews?rating=${rating}`).expect(400);
      }
    });

    it('averages what several customers say', async () => {
      const product = await createProduct('RA');
      for (const [customer, rating] of [[buyer, 5], [stranger, 2]] as [Customer, number][]) {
        await received(customer, product.variantId);
        await review(customer, { rating }, product.productId).expect(200);
      }

      const { body } = await list(product.productId).expect(200);
      expect(body.summary).toEqual({ average: 3.5, count: 2, distribution: [0, 1, 0, 0, 1] });
    });

    it('is written once per purchase: the customer cannot write again, change it or take it back', async () => {
      const product = await receivedProduct(buyer);
      const first = await review(buyer, { rating: 2, comment: 'Regular' }, product.productId).expect(200);

      const again = await review(buyer, { rating: 5, comment: 'Mejor de lo que pensaba' }, product.productId).expect(422);

      expect(again.body.code).toBe('review_already_written');
      const mine = await as(buyer, ctx.http().get(`/api/products/${product.productId}/reviews/mine`)).expect(200);
      expect(mine.body.canReview).toBe(false);
      expect(mine.body.review).toMatchObject({ id: first.body.id, rating: 2, comment: 'Regular' });
      expect((await list(product.productId).expect(200)).body.summary).toEqual({ average: 2, count: 1, distribution: [0, 1, 0, 0, 0] });
      await as(buyer, ctx.http().delete(`/api/products/${product.productId}/reviews/mine`)).expect(404);
      await as(buyer, ctx.http().put(`/api/admin/reviews/${first.body.id}`)).send({ title: 'x', comment: 'y' }).expect(403);
    });

    it('keeps a double click from writing it twice: one goes through and the other is told it was written', async () => {
      const product = await receivedProduct(buyer);

      const responses = await Promise.all([
        review(buyer, { rating: 4, comment: 'Una' }, product.productId),
        review(buyer, { rating: 4, comment: 'Dos' }, product.productId),
      ]);

      expect(responses.map((response) => response.status).sort()).toEqual([200, 422]);
      expect(responses.find((response) => response.status === 422)?.body.code).toBe('review_already_written');
      expect((await list(product.productId).expect(200)).body.summary.count).toBe(1);
      const stored = await ctx.http().get(`/api/products/${product.productId}`).expect(200);
      expect(stored.body.ratingCount).toBe(1);
    });

    it('can be written again for each new purchase of the same product', async () => {
      const product = await receivedProduct(buyer);
      await review(buyer, { rating: 2, comment: 'La primera compra' }, product.productId).expect(200);
      await review(buyer, { rating: 5 }, product.productId).expect(422);

      await received(buyer, product.variantId);
      const mine = await as(buyer, ctx.http().get(`/api/products/${product.productId}/reviews/mine`)).expect(200);
      expect(mine.body.canReview).toBe(true);
      const second = await review(buyer, { rating: 5, comment: 'La segunda compra' }, product.productId).expect(200);

      expect(second.body.comment).toBe('La segunda compra');
      const { body } = await list(product.productId).expect(200);
      expect(body.reviews.items).toHaveLength(2);
      expect(body.summary).toEqual({ average: 3.5, count: 2, distribution: [0, 1, 0, 0, 1] });
      await review(buyer, { rating: 1 }, product.productId).expect(422);
    });

    it.each([
      [{ rating: 0 }],
      [{ rating: 6 }],
      [{ rating: 3.5 }],
      [{ rating: 'five' }],
      [{}],
      [{ rating: 5, comment: 'x'.repeat(2001) }],
      [{ rating: 5, title: 'x'.repeat(121) }],
      [{ rating: 5, extra: 1 }],
    ])('refuses %j', async (body) => {
      await review(buyer, body, productId).expect(400);
    });

    it('is not offered for a product that is not published', async () => {
      const retired = await createProduct('RH');
      await asAdmin(ctx.http().delete(`/api/admin/products/${retired.productId}`)).expect(204);

      await list(retired.productId).expect(404);
    });
  });

  describe('moderation', () => {
    it('is for admins only', async () => {
      await ctx.http().get('/api/admin/reviews').expect(401);
      await as(buyer, ctx.http().get('/api/admin/reviews')).expect(403);
    });

    it('hides a review without deleting it, and shows it again', async () => {
      const product = await receivedProduct(buyer);
      const written = await review(buyer, { rating: 1, comment: 'Mala' }, product.productId).expect(200);

      await asAdmin(ctx.http().put(`/api/admin/reviews/${written.body.id}/hidden`)).send({ hidden: true }).expect(200);

      const hidden = (await list(product.productId).expect(200)).body;
      expect(hidden.reviews.items).toEqual([]);
      expect(hidden.summary.count).toBe(0);
      expect((await ctx.http().get(`/api/products/${product.productId}`).expect(200)).body.ratingCount).toBe(0);
      const hiddenList = await asAdmin(ctx.http().get(`/api/admin/reviews?visibility=hidden&productId=${product.productId}`)).expect(200);
      expect(hiddenList.body.items.map((r: { id: string }) => r.id)).toEqual([written.body.id]);

      await asAdmin(ctx.http().put(`/api/admin/reviews/${written.body.id}/hidden`)).send({ hidden: false }).expect(200);
      expect((await list(product.productId).expect(200)).body.summary.count).toBe(1);
    });

    it('corrects the words of a review, keeping its stars', async () => {
      const product = await receivedProduct(buyer);
      const written = await review(buyer, { rating: 2, title: 'Malo', comment: 'Groserías' }, product.productId).expect(200);

      const edited = await asAdmin(ctx.http().put(`/api/admin/reviews/${written.body.id}`)).send({ title: '  Malo ', comment: ' Texto corregido ' }).expect(200);

      expect(edited.body).toMatchObject({ title: 'Malo', comment: 'Texto corregido', rating: 2 });
      expect((await list(product.productId).expect(200)).body.reviews.items[0].comment).toBe('Texto corregido');
      await asAdmin(ctx.http().put(`/api/admin/reviews/${written.body.id}`)).send({ title: 'x'.repeat(121) }).expect(400);
      await asAdmin(ctx.http().put('/api/admin/reviews/00000000-0000-4000-8000-000000000000')).send({ title: '', comment: '' }).expect(404);
    });

    it('answers in public, and takes the answer away with a blank one', async () => {
      const product = await receivedProduct(buyer);
      const written = await review(buyer, { rating: 3, comment: 'Normal' }, product.productId).expect(200);

      await asAdmin(ctx.http().put(`/api/admin/reviews/${written.body.id}/reply`)).send({ reply: '  Gracias por tu opinión ' }).expect(200);
      expect((await list(product.productId).expect(200)).body.reviews.items[0].reply).toBe('Gracias por tu opinión');

      await asAdmin(ctx.http().put(`/api/admin/reviews/${written.body.id}/reply`)).send({ reply: '' }).expect(200);
      expect((await list(product.productId).expect(200)).body.reviews.items[0].reply).toBeNull();
    });

    it('lists with the product it is about, and filters by product', async () => {
      const product = await receivedProduct(buyer);
      await review(buyer, { rating: 5 }, product.productId).expect(200);

      const response = await asAdmin(ctx.http().get(`/api/admin/reviews?productId=${product.productId}`)).expect(200);

      expect(response.body.items).toHaveLength(1);
      expect(response.body.items[0]).toMatchObject({ productId: product.productId, rating: 5 });
      expect(response.body.items[0].productName).toMatch(/^Review /);
      await asAdmin(ctx.http().get('/api/admin/reviews?visibility=nope')).expect(400);
    });

    it('leaves out the reviews of a product that was retired', async () => {
      const product = await receivedProduct(buyer);
      await review(buyer, { rating: 5 }, product.productId).expect(200);
      await asAdmin(ctx.http().delete(`/api/admin/products/${product.productId}`)).expect(204);

      const response = await asAdmin(ctx.http().get(`/api/admin/reviews?productId=${product.productId}`)).expect(200);

      expect(response.body.items).toEqual([]);
      expect(response.body.total).toBe(0);
    });

    it('refuses what is not a review', async () => {
      const unknown = '00000000-0000-4000-8000-000000000000';
      await asAdmin(ctx.http().put(`/api/admin/reviews/${unknown}/hidden`)).send({ hidden: true }).expect(404);
      await asAdmin(ctx.http().put(`/api/admin/reviews/${unknown}/reply`)).send({ reply: 'x' }).expect(404);
      await asAdmin(ctx.http().put(`/api/admin/reviews/${unknown}/hidden`)).send({}).expect(400);
      await asAdmin(ctx.http().put(`/api/admin/reviews/${unknown}/hidden`)).send({ hidden: 'false' }).expect(400);
    });
  });
});
