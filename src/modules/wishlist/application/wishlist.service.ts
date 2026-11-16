import { Injectable } from '@nestjs/common';
import { BusinessRuleError, EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { Product, ProductRepository } from '../../catalog/domain/product.js';
import { MAX_WISHLIST_ITEMS, WishlistRepository } from '../domain/wishlist.js';

const isForSale = (product: Product): boolean => product.published && product.variants.some((variant) => variant.active);

/**
 * The products a signed-in customer saved to come back to. Only the product ids are stored: what is shown (name,
 * price, stars, stock) is read from the catalog every time, and a product that left the shop quietly drops out of the
 * list (it comes back if it is published again).
 */
@Injectable()
export class WishlistService {
  constructor(
    private readonly wishlist: WishlistRepository,
    private readonly products: ProductRepository,
  ) {}

  public async list(userId: string): Promise<Product[]> {
    const ids = await this.wishlist.listProductIds(userId);
    return (await this.products.findByIds(ids)).filter(isForSale);
  }

  public async add(userId: string, productId: string): Promise<void> {
    const product = await this.products.findById(productId);
    if (!product || !isForSale(product)) {
      throw new EntityNotFoundError('Product', productId);
    }
    if (await this.wishlist.has(userId, productId)) {
      return;
    }
    if ((await this.wishlist.count(userId)) >= MAX_WISHLIST_ITEMS) {
      throw new BusinessRuleError(`The wishlist holds up to ${MAX_WISHLIST_ITEMS} products`, 'wishlist_full');
    }
    await this.wishlist.add(userId, productId);
  }

  public remove(userId: string, productId: string): Promise<void> {
    return this.wishlist.remove(userId, productId);
  }
}
