import { beforeEach, describe, expect, it } from 'vitest';
import { BusinessRuleError, EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { Product, ProductRepository } from '../../catalog/domain/product.js';
import { MAX_WISHLIST_ITEMS, WishlistRepository } from '../domain/wishlist.js';
import { WishlistService } from './wishlist.service.js';

class FakeWishlist extends WishlistRepository {
  public saved: { userId: string; productId: string }[] = [];

  public async listProductIds(userId: string) {
    return this.saved.filter((item) => item.userId === userId).map((item) => item.productId).reverse();
  }
  public async count(userId: string) {
    return this.saved.filter((item) => item.userId === userId).length;
  }
  public async has(userId: string, productId: string) {
    return this.saved.some((item) => item.userId === userId && item.productId === productId);
  }
  public async add(userId: string, productId: string) {
    this.saved.push({ userId, productId });
  }
  public async remove(userId: string, productId: string) {
    this.saved = this.saved.filter((item) => !(item.userId === userId && item.productId === productId));
  }
}

const product = (id: string, overrides: Partial<Product> = {}) =>
  ({ id, published: true, variants: [{ active: true }], ...overrides }) as unknown as Product;

describe('WishlistService', () => {
  let wishlist: FakeWishlist;
  let catalog: Product[];
  let service: WishlistService;

  beforeEach(() => {
    wishlist = new FakeWishlist();
    catalog = [product('p-1'), product('p-2')];
    const products = {
      findById: async (id: string) => catalog.find((item) => item.id === id) ?? null,
      findByIds: async (ids: string[]) => ids.flatMap((id) => catalog.find((item) => item.id === id) ?? []),
    } as unknown as ProductRepository;
    service = new WishlistService(wishlist, products);
  });

  it('saves a product and lists it, most recent first', async () => {
    await service.add('u-1', 'p-1');
    await service.add('u-1', 'p-2');

    expect((await service.list('u-1')).map((item) => item.id)).toEqual(['p-2', 'p-1']);
  });

  it('keeps each customer list apart', async () => {
    await service.add('u-1', 'p-1');

    expect(await service.list('u-2')).toEqual([]);
  });

  it('saving the same product twice changes nothing', async () => {
    await service.add('u-1', 'p-1');
    await service.add('u-1', 'p-1');

    expect(wishlist.saved).toHaveLength(1);
  });

  it.each([
    ['one that does not exist', 'missing'],
    ['one that is not published', 'draft'],
    ['one without a variant to buy', 'empty'],
  ])('refuses %s', async (_label, id) => {
    catalog.push(product('draft', { published: false }), product('empty', { variants: [{ active: false }] } as Partial<Product>));

    await expect(service.add('u-1', id)).rejects.toBeInstanceOf(EntityNotFoundError);
    expect(wishlist.saved).toHaveLength(0);
  });

  it('takes a product out, and does not mind one that was not there', async () => {
    await service.add('u-1', 'p-1');

    await service.remove('u-1', 'p-1');
    await service.remove('u-1', 'p-1');

    expect(await service.list('u-1')).toEqual([]);
  });

  it('leaves out of the list what left the shop, and brings it back when it returns', async () => {
    await service.add('u-1', 'p-1');
    await service.add('u-1', 'p-2');

    catalog = [product('p-1', { published: false }), product('p-2')];
    expect((await service.list('u-1')).map((item) => item.id)).toEqual(['p-2']);

    catalog = [product('p-1'), product('p-2')];
    expect(await service.list('u-1')).toHaveLength(2);
  });

  it('stops at the limit, but still lets a product that is already there be saved again', async () => {
    await service.add('u-1', 'p-1');
    for (let i = 1; i < MAX_WISHLIST_ITEMS; i++) {
      wishlist.saved.push({ userId: 'u-1', productId: `filler-${i}` });
    }

    await expect(service.add('u-1', 'p-2')).rejects.toMatchObject({ code: 'wishlist_full' });
    await expect(service.add('u-1', 'p-2')).rejects.toBeInstanceOf(BusinessRuleError);
    await expect(service.add('u-1', 'p-1')).resolves.toBeUndefined();
    expect(wishlist.saved).toHaveLength(MAX_WISHLIST_ITEMS);
  });
});
