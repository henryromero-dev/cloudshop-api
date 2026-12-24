import { Inject, Injectable } from '@nestjs/common';
import {
  BusinessRuleError,
  InsufficientStockError,
} from '../../../common/errors/domain.errors.js';
import { finalPrice } from '../../catalog/domain/pricing.js';
import { ProductRepository } from '../../catalog/domain/product.js';
import { SettingsService } from '../../settings/application/settings.service.js';
import {
  CHECKOUT_POLICY,
  CartItem,
  MAX_LINE_QUANTITY,
  ParcelItem,
  Quote,
  QuoteLine,
  buildQuote,
} from '../domain/checkout.js';
import type { CheckoutPolicy } from '../domain/checkout.js';

/**
 * Prices a cart from the catalog. The client only ever sends variant ids and quantities:
 * prices, availability and shipping are always decided here, never trusted from the request.
 */
@Injectable()
export class QuoteService {
  constructor(
    private readonly products: ProductRepository,
    @Inject(CHECKOUT_POLICY) private readonly policy: CheckoutPolicy,
    private readonly settings: SettingsService,
  ) {}

  public async quote(items: CartItem[]): Promise<Quote> {
    const quantities = new Map<string, number>();
    for (const item of items) {
      quantities.set(
        item.variantId,
        (quantities.get(item.variantId) ?? 0) + item.quantity,
      );
    }
    if (!quantities.size) {
      throw new BusinessRuleError('The cart is empty', 'empty_cart');
    }

    const found = await this.products.findPurchasableVariants([
      ...quantities.keys(),
    ]);
    const byId = new Map(found.map((variant) => [variant.variantId, variant]));

    const lines: QuoteLine[] = [];
    const parcel: ParcelItem[] = [];
    for (const [variantId, quantity] of quantities) {
      const variant = byId.get(variantId);
      if (!variant) {
        throw new BusinessRuleError(
          `Unknown variant ${variantId}`,
          'unknown_variant',
        );
      }
      if (!variant.active || !variant.published) {
        throw new BusinessRuleError(
          `${variant.name} is not available`,
          'variant_unavailable',
        );
      }
      if (quantity > MAX_LINE_QUANTITY) {
        throw new BusinessRuleError(
          `At most ${MAX_LINE_QUANTITY} units per item`,
          'quantity_too_high',
        );
      }
      if (variant.stock < quantity) {
        throw new InsufficientStockError(variantId);
      }
      lines.push({
        variantId,
        productId: variant.productId,
        name: variant.name,
        sku: variant.sku,
        image: variant.image,
        unitPrice: finalPrice(variant),
        quantity,
      });
      parcel.push({
        weight: variant.weight,
        freeShipping: variant.freeShipping,
        quantity,
      });
    }
    return buildQuote(
      lines,
      parcel,
      await this.settings.shippingPolicy(),
      this.policy.currency,
    );
  }
}
