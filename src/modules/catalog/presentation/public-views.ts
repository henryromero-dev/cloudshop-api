import type { Page } from '../../../common/domain/page.js';
import type { Category } from '../domain/category.js';
import type { Product } from '../domain/product.js';

/**
 * What the public storefront may see: no audit trail (who created or edited a record) and only variants that can be sold.
 */
export type PublicProduct = Omit<Product, 'createdBy' | 'updatedBy' | 'variants'> & {
  variants: Product['variants'];
};
export type PublicCategory = Omit<Category, 'createdBy' | 'updatedBy'>;

export const toPublicProduct = (product: Product): PublicProduct => {
  const { createdBy: _createdBy, updatedBy: _updatedBy, ...visible } = product;
  return { ...visible, variants: product.variants.filter((variant) => variant.active) };
};

export const toPublicCategory = (category: Category): PublicCategory => {
  const { createdBy: _createdBy, updatedBy: _updatedBy, ...visible } = category;
  return visible;
};

export const toPublicPage = <T, V>(page: Page<T>, convert: (item: T) => V): Page<V> => ({
  ...page,
  items: page.items.map(convert),
});
