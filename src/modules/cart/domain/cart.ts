/** What the cart remembers about a line: only the variant and how many; everything else is read from the catalog. */
export interface CartItem {
  variantId: string;
  quantity: number;
}

/** A cart line as the storefront shows it, priced with today's catalog data. */
export interface CartLine {
  productId: string;
  variantId: string;
  name: string;
  image: string;
  unitPrice: number;
  quantity: number;
}

export abstract class CartRepository {
  public abstract find(userId: string): Promise<CartItem[]>;
  /** Replaces the whole cart of a user. */
  public abstract replace(userId: string, items: CartItem[]): Promise<void>;
}
