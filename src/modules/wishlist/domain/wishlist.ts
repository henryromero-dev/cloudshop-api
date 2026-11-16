export const MAX_WISHLIST_ITEMS = 200;

export abstract class WishlistRepository {
  /** The products a customer saved, most recently saved first. */
  public abstract listProductIds(userId: string): Promise<string[]>;
  public abstract count(userId: string): Promise<number>;
  public abstract has(userId: string, productId: string): Promise<boolean>;
  public abstract add(userId: string, productId: string): Promise<void>;
  public abstract remove(userId: string, productId: string): Promise<void>;
}
