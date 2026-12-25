import { describe, expect, it } from 'vitest';
import {
  BusinessRuleError,
  InsufficientStockError,
} from '../../../common/errors/domain.errors.js';
import {
  ProductRepository,
  PurchasableVariant,
} from '../../catalog/domain/product.js';
import { PromotionsService } from '../../promotions/application/promotions.service.js';
import { CheckoutPolicy } from '../domain/checkout.js';
import { SettingsService } from '../../settings/application/settings.service.js';
import { QuoteService } from './quote.service.js';

const policy: CheckoutPolicy = {
  currency: 'USD',
  paypalClientId: null,
};

const variant = (
  overrides: Partial<PurchasableVariant> = {},
): PurchasableVariant => ({
  productId: 'p-1',
  variantId: 'v-1',
  productName: 'Tee',
  weight: 0.4,
  freeShipping: false,
  name: 'Tee Black S',
  sku: 'TEE-BLK-S',
  image: '',
  price: 40,
  discount: 0,
  tax: 10,
  stock: 5,
  active: true,
  published: true,
  ...overrides,
});

const serviceWith = (
  variants: PurchasableVariant[],
  promotions?: PromotionsService,
) => {
  const catalog = {
    findPurchasableVariants: async (ids: string[]) =>
      variants.filter((item) => ids.includes(item.variantId)),
  } as unknown as ProductRepository;
  const settings = {
    shippingPolicy: async () => ({
      rates: [{ upToKg: 1, cost: 4 }],
      overCost: 9,
      freeFromEnabled: true,
      freeFrom: 75,
    }),
  } as unknown as SettingsService;
  return new QuoteService(catalog, policy, settings, promotions);
};

describe('QuoteService', () => {
  it('prices from the catalog with tax and discount, ignoring anything the client could claim', async () => {
    const service = serviceWith([
      variant({ price: 100, tax: 10, discount: 10 }),
    ]);

    const quote = await service.quote([{ variantId: 'v-1', quantity: 2 }]);

    expect(quote.lines[0].unitPrice).toBe(99);
    expect(quote).toMatchObject({
      itemTotal: 198,
      shippingCost: 0,
      total: 198,
    });
  });

  it('charges by the weight the catalog says, leaving out what ships free', async () => {
    const service = serviceWith([
      variant({ price: 10 }),
      variant({ variantId: 'v-2', price: 10, weight: 8, freeShipping: true }),
    ]);

    const quote = await service.quote([
      { variantId: 'v-1', quantity: 3 },
      { variantId: 'v-2', quantity: 1 },
    ]);

    expect(quote.shippingCost).toBe(9);
  });

  it('merges duplicate lines before checking stock', async () => {
    const service = serviceWith([variant({ stock: 3 })]);

    const quote = await service.quote([
      { variantId: 'v-1', quantity: 1 },
      { variantId: 'v-1', quantity: 2 },
    ]);
    expect(quote.lines).toHaveLength(1);
    expect(quote.lines[0].quantity).toBe(3);

    await expect(
      service.quote([
        { variantId: 'v-1', quantity: 2 },
        { variantId: 'v-1', quantity: 2 },
      ]),
    ).rejects.toBeInstanceOf(InsufficientStockError);
  });

  it('rejects empty carts, unknown, inactive and unpublished variants', async () => {
    const service = serviceWith([
      variant({ variantId: 'inactive', active: false }),
      variant({ variantId: 'draft', published: false }),
    ]);

    await expect(service.quote([])).rejects.toMatchObject({
      code: 'empty_cart',
    });
    await expect(
      service.quote([{ variantId: 'nope', quantity: 1 }]),
    ).rejects.toMatchObject({ code: 'unknown_variant' });
    await expect(
      service.quote([{ variantId: 'inactive', quantity: 1 }]),
    ).rejects.toBeInstanceOf(BusinessRuleError);
    await expect(
      service.quote([{ variantId: 'draft', quantity: 1 }]),
    ).rejects.toMatchObject({ code: 'variant_unavailable' });
  });

  it('caps the quantity of a single line', async () => {
    const service = serviceWith([variant({ stock: 1000 })]);
    await expect(
      service.quote([{ variantId: 'v-1', quantity: 51 }]),
    ).rejects.toMatchObject({ code: 'quantity_too_high' });
  });

  it('applies a validated promo code and evaluates free shipping on the net item total', async () => {
    const promotions = {
      evaluateForCheckout: async () => ({
        promoCodeId: 'pc-1',
        code: 'MARIA10',
        discountType: 'percentage',
        discountValue: 10,
        maxDiscount: null,
        discountAmount: 8,
        promoterId: 'pr-1',
        commissionRate: 15,
      }),
    } as unknown as PromotionsService;
    const service = serviceWith(
      [variant({ price: 80, tax: 0, weight: 0.5 })],
      promotions,
    );

    const quote = await service.quote([{ variantId: 'v-1', quantity: 1 }], {
      promoCode: 'MARIA10',
    });

    expect(quote).toMatchObject({
      itemTotal: 80,
      promoDiscount: 8,
      shippingCost: 4,
      total: 76,
      promo: { code: 'MARIA10', discountAmount: 8 },
    });
  });
});
