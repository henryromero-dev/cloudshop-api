import { Audit } from '../../../common/domain/audit.js';
import { Page, PageRequest } from '../../../common/domain/page.js';
import { Color, Gender, Size } from '../../reference-data/domain/reference-data.js';

export interface Variant {
  id: string;
  name: string;
  sku: string;
  stock: number;
  price: number;
  discount: number;
  tax: number;
  image: string;
  isMain: boolean;
  active: boolean;
  zIndex: number;
  color: Color | null;
  size: Size | null;
  gender: Gender | null;
}

export interface Product extends Audit {
  id: string;
  name: string;
  description: string;
  brand: string;
  weight: number;
  freeShipping: boolean;
  keywords: string;
  published: boolean;
  featured: boolean;
  isNew: boolean;
  mainImage: string;
  ratingAverage: number;
  ratingCount: number;
  categoryIds: string[];
  variants: Variant[];
}

export interface VariantInput {
  id?: string;
  name: string;
  sku: string;
  stock: number;
  /**
   * The stock the admin saw when the form was opened. If the field was left untouched the stock sales have
   * left is kept; if it was edited while sales happened meanwhile, the save is rejected instead of overwriting them.
   */
  expectedStock?: number;
  price: number;
  discount: number;
  tax: number;
  image: string;
  active: boolean;
  colorId: string | null;
  sizeId: string | null;
  genderId: string | null;
}

export interface ProductInput {
  name: string;
  description: string;
  brand: string;
  weight: number;
  freeShipping: boolean;
  keywords: string;
  published: boolean;
  featured: boolean;
  isNew: boolean;
  mainImage: string;
  categoryIds: string[];
  variants: VariantInput[];
}

export const ShopOrderBy = {
  PriceAsc: 'price-asc',
  PriceDesc: 'price-desc',
  NameAsc: 'name-asc',
  NameDesc: 'name-desc',
} as const;
export type ShopOrderBy = (typeof ShopOrderBy)[keyof typeof ShopOrderBy];

export interface ShopFilter extends PageRequest {
  productName?: string;
  categoryId?: string;
  colorId?: string;
  sizeId?: string;
  genderCode?: string;
  orderBy?: ShopOrderBy;
}

export interface ProductListFilter {
  name?: string;
  brand?: string;
  published?: boolean;
}

export interface VariantOption {
  productId: string;
  variantId: string;
  name: string;
  sku: string;
  image: string;
  price: number;
  discount: number;
  tax: number;
}

/**
 * A variant as seen by checkout: everything needed to price it and to decide whether it can be sold.
 */
export interface PurchasableVariant extends VariantOption {
  productName: string;
  weight: number;
  freeShipping: boolean;
  stock: number;
  active: boolean;
  published: boolean;
}

export interface StockLine {
  variantId: string;
  quantity: number;
}

export abstract class ProductRepository {
  public abstract list(request: PageRequest, filter: ProductListFilter): Promise<Page<Product>>;
  public abstract search(filter: ShopFilter): Promise<Page<Product>>;
  public abstract listFeatured(limit: number): Promise<Product[]>;
  public abstract listNew(limit: number): Promise<Product[]>;
  public abstract findById(id: string): Promise<Product | null>;
  public abstract findByIds(ids: string[]): Promise<Product[]>;
  public abstract findVariantOptions(query: string, limit: number): Promise<VariantOption[]>;
  public abstract findPurchasableVariants(ids: string[]): Promise<PurchasableVariant[]>;
  public abstract create(input: ProductInput, actor: string): Promise<Product>;
  public abstract update(id: string, input: ProductInput, actor: string): Promise<Product | null>;
  public abstract delete(id: string, actor: string): Promise<boolean>;
  public abstract updateRating(id: string, average: number, count: number): Promise<void>;
  public abstract incrementStock(lines: StockLine[]): Promise<void>;
  public abstract decrementStock(lines: StockLine[], options?: { sellableOnly?: boolean }): Promise<void>;
}
