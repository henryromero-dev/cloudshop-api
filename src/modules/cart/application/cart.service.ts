import { Injectable } from '@nestjs/common';
import { finalPrice } from '../../catalog/domain/pricing.js';
import { ProductRepository } from '../../catalog/domain/product.js';
import { MAX_LINE_QUANTITY } from '../../orders/domain/checkout.js';
import { CartItem, CartLine, CartRepository } from '../domain/cart.js';

interface SettledCart {
  items: CartItem[];
  lines: CartLine[];
}

/**
 * The shopping cart of a signed-in customer, kept in the database so it follows them between devices.
 * It stores variant ids and quantities only: prices, names and availability are always read from the catalog,
 * and lines that cannot be bought anymore (retired, unpublished, out of stock) quietly drop out.
 */
@Injectable()
export class CartService {
  constructor(
    private readonly carts: CartRepository,
    private readonly products: ProductRepository,
  ) {}

  /** The saved cart as it can be bought today. Reading never changes what is saved: a line that is out of stock for a while comes back with the stock. */
  public async get(userId: string): Promise<CartLine[]> {
    return (await this.settle(await this.carts.find(userId))).lines;
  }

  /** Prices a cart that is not saved anywhere (a guest's). */
  public async price(items: CartItem[]): Promise<CartLine[]> {
    return (await this.settle(items)).lines;
  }

  public async replace(userId: string, items: CartItem[]): Promise<CartLine[]> {
    const settled = await this.settle(items);
    await this.carts.replace(userId, settled.items);
    return settled.lines;
  }

  /** Adds items (typically the guest cart built before signing in) on top of what the account already has. */
  public async merge(userId: string, incoming: CartItem[]): Promise<CartLine[]> {
    const current = await this.carts.find(userId);
    return this.replace(userId, [...current, ...incoming]);
  }

  public async clear(userId: string): Promise<void> {
    await this.carts.replace(userId, []);
  }

  private async settle(items: CartItem[]): Promise<SettledCart> {
    const quantities = new Map<string, number>();
    for (const item of items) {
      quantities.set(item.variantId, (quantities.get(item.variantId) ?? 0) + item.quantity);
    }
    if (!quantities.size) {
      return { items: [], lines: [] };
    }

    const found = await this.products.findPurchasableVariants([...quantities.keys()]);
    const byId = new Map(found.map((variant) => [variant.variantId, variant]));

    const settled: SettledCart = { items: [], lines: [] };
    for (const [variantId, wanted] of quantities) {
      const variant = byId.get(variantId);
      if (!variant || !variant.active || !variant.published || variant.stock < 1) {
        continue;
      }
      const quantity = Math.min(wanted, MAX_LINE_QUANTITY, variant.stock);
      settled.items.push({ variantId, quantity });
      settled.lines.push({
        productId: variant.productId,
        variantId,
        name: variant.name,
        image: variant.image,
        unitPrice: finalPrice(variant),
        quantity,
      });
    }
    return settled;
  }
}
