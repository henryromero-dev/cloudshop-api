import { beforeEach, describe, expect, it } from 'vitest';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { UnitOfWork } from '../../../common/domain/unit-of-work.js';
import { Product, ProductRepository } from '../../catalog/domain/product.js';
import { Order, OrderRepository } from '../../orders/domain/order.js';
import { NewReview, Review, ReviewRepository } from '../domain/review.js';
import { ReviewsService } from './reviews.service.js';

const user = { id: 'u-1', username: 'ana', role: 'customer' } as AuthenticatedUser;

class FakeReviews extends ReviewRepository {
  public rows: Review[] = [];

  public async findById(id: string) {
    return this.rows.find((row) => row.id === id) ?? null;
  }
  public async listByUserAndProduct(userId: string, productId: string) {
    return this.rows.filter((row) => row.userId === userId && row.productId === productId).reverse();
  }
  public async create(review: NewReview) {
    const created = { ...review, id: `r-${this.rows.length + 1}`, reply: null, repliedAt: null, hiddenAt: null, hiddenBy: null, createdAt: new Date(), updatedAt: new Date() };
    this.rows.push(created);
    return created;
  }
  public async setText(id: string, text: { title: string; comment: string }) {
    const row = await this.findById(id);
    return row ? Object.assign(row, text) : null;
  }
  public locked: string[] = [];
  public async listVisible(): Promise<never> {
    throw new Error('not needed');
  }
  public async lockProduct(productId: string) {
    this.locked.push(productId);
  }
  public async productIdsReviewedInOrder(userId: string, orderId: string) {
    return this.rows.filter((row) => row.userId === userId && row.orderId === orderId).map((row) => row.productId);
  }
  public async distribution(productId: string) {
    const stars = [0, 0, 0, 0, 0];
    this.rows.filter((row) => row.productId === productId && !row.hiddenAt).forEach((row) => (stars[row.rating - 1] += 1));
    return stars;
  }
  public async listAdmin(): Promise<never> {
    throw new Error('not needed');
  }
  public async setHidden(id: string, hidden: boolean, actor: string) {
    const row = await this.findById(id);
    return row ? Object.assign(row, { hiddenAt: hidden ? new Date() : null, hiddenBy: hidden ? actor : null }) : null;
  }
  public async setReply(id: string, reply: string | null) {
    const row = await this.findById(id);
    return row ? Object.assign(row, { reply }) : null;
  }
}

class FakeProducts {
  public published = true;
  public rating: { average: number; count: number } | null = null;

  public variants = [
    { id: 'v-black-s', color: { name: 'Negro', hex: '#000000' }, size: { code: 'S' } },
    { id: 'v-pink-m', color: { name: 'Rosa', hex: '#e6177e' }, size: { code: 'M' } },
  ];

  public async findById(id: string) {
    return { id, published: this.published, variants: this.variants } as unknown as Product;
  }
  public async updateRating(_id: string, average: number, count: number) {
    this.rating = { average, count };
  }
}

const purchase = (id: string, firstName = 'Ana', lastName = 'López', variantIds = ['v-black-s']) =>
  ({
    id,
    shipping: { cost: 0, details: { firstName, lastName } },
    items: variantIds.map((variantId) => ({ variantId, productId: 'p-1' })),
  }) as unknown as Order;

describe('ReviewsService', () => {
  let reviews: FakeReviews;
  let products: FakeProducts;
  let delivered: Order[];
  let service: ReviewsService;

  const write = (rating = 4) => service.save(user, 'p-1', { rating, title: '', comment: '' });

  beforeEach(() => {
    reviews = new FakeReviews();
    products = new FakeProducts();
    delivered = [purchase('o-1')];
    const orders = { listDeliveredWith: async () => delivered } as unknown as OrderRepository;
    const unitOfWork = { run: async <T>(work: () => Promise<T>) => work() } as unknown as UnitOfWork;
    service = new ReviewsService(reviews, products as unknown as ProductRepository, orders, unitOfWork);
  });

  it('only lets a customer who received the product write about it', async () => {
    delivered = [];

    await expect(write(5)).rejects.toMatchObject({ code: 'review_not_received' });
    expect(reviews.rows).toHaveLength(0);
    expect((await service.mine(user, 'p-1')).canReview).toBe(false);
  });

  it('writes it for the purchase, with a short name, trimmed, and updates the stars of the product', async () => {
    const saved = await service.save(user, 'p-1', { rating: 4, title: ' Bien ', comment: ' Todo ok ' });

    expect(saved).toMatchObject({ orderId: 'o-1', authorName: 'Ana L.', title: 'Bien', comment: 'Todo ok', rating: 4 });
    expect(products.rating).toEqual({ average: 4, count: 1 });
  });

  it('keeps the color and size of what was bought, as they were then', async () => {
    const saved = await write(5);

    expect(saved.variants).toEqual([{ color: 'Negro', colorHex: '#000000', size: 'S' }]);
  });

  it('keeps every variant of the product that the purchase had', async () => {
    delivered = [purchase('o-1', 'Ana', 'López', ['v-black-s', 'v-pink-m', 'v-black-s'])];

    const saved = await write(5);

    expect(saved.variants).toEqual([
      { color: 'Negro', colorHex: '#000000', size: 'S' },
      { color: 'Rosa', colorHex: '#e6177e', size: 'M' },
    ]);
  });

  it('writes under the lock of the product, so two at once cannot both go through', async () => {
    await write(4);
    const written = reviews.rows[0];
    await service.setHidden(written.id, true, 'admin');

    expect(reviews.locked).toEqual(['p-1', 'p-1']);
  });

  it('tells which products of an order were reviewed', async () => {
    await write(4);

    expect(await service.reviewedInOrder(user, 'o-1')).toEqual(['p-1']);
    expect(await service.reviewedInOrder(user, 'o-2')).toEqual([]);
  });

  it('is written once per purchase: a second try for the same one is refused and changes nothing', async () => {
    await write(1);

    await expect(write(5)).rejects.toMatchObject({ code: 'review_already_written' });
    expect(reviews.rows).toHaveLength(1);
    expect(reviews.rows[0].rating).toBe(1);
    expect((await service.mine(user, 'p-1')).canReview).toBe(false);
  });

  it('allows another review for each new purchase of the product, oldest purchase first', async () => {
    await write(2);
    delivered = [purchase('o-1'), purchase('o-2', 'Ana', 'Pérez')];

    expect((await service.mine(user, 'p-1')).canReview).toBe(true);
    const second = await write(5);

    expect(second).toMatchObject({ orderId: 'o-2', authorName: 'Ana P.' });
    expect(products.rating).toEqual({ average: 3.5, count: 2 });
    expect((await service.mine(user, 'p-1')).canReview).toBe(false);
    await expect(write(5)).rejects.toMatchObject({ code: 'review_already_written' });
  });

  it('shows the latest review of the customer as theirs', async () => {
    await write(2);
    delivered = [purchase('o-1'), purchase('o-2')];
    await write(5);

    expect((await service.mine(user, 'p-1')).review?.rating).toBe(5);
  });

  it('lets an admin correct the words, trimmed, and leaves the stars as they were', async () => {
    const written = await service.save(user, 'p-1', { rating: 2, title: 'Mal', comment: 'Groserías' });

    const edited = await service.edit(written.id, { title: ' Mal ', comment: ' Texto corregido ' }, 'admin');

    expect(edited).toMatchObject({ title: 'Mal', comment: 'Texto corregido', rating: 2 });
    expect(products.rating).toEqual({ average: 2, count: 1 });
  });

  it('takes a hidden review out of the stars, and puts it back when shown', async () => {
    const written = await write(2);

    await service.setHidden(written.id, true, 'admin');
    expect(products.rating).toEqual({ average: 0, count: 0 });

    await service.setHidden(written.id, false, 'admin');
    expect(products.rating).toEqual({ average: 2, count: 1 });
  });

  it('keeps a blank answer from being saved as text', async () => {
    const written = await write(3);

    expect((await service.reply(written.id, '  Gracias ', 'admin')).reply).toBe('Gracias');
    expect((await service.reply(written.id, '   ', 'admin')).reply).toBeNull();
  });

  it('knows nothing of a product that is not published, or a review that does not exist', async () => {
    products.published = false;
    await expect(service.mine(user, 'p-1')).rejects.toBeInstanceOf(EntityNotFoundError);
    await expect(service.reply('missing', 'x', 'admin')).rejects.toBeInstanceOf(EntityNotFoundError);
    await expect(service.edit('missing', { title: '', comment: '' }, 'admin')).rejects.toBeInstanceOf(EntityNotFoundError);
  });
});
