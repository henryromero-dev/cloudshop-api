import { Injectable } from '@nestjs/common';
import { Page, PageRequest } from '../../../common/domain/page.js';
import { BusinessRuleError, EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { MediaService } from '../../media/application/media.service.js';
import { CategoryRepository } from '../domain/category.js';
import {
  Product,
  ProductInput,
  ProductListFilter,
  ProductRepository,
  ShopFilter,
  VariantOption,
} from '../domain/product.js';

const VARIANT_OPTIONS_LIMIT = 25;

@Injectable()
export class ProductsService {
  constructor(
    private readonly products: ProductRepository,
    private readonly categories: CategoryRepository,
    private readonly media: MediaService,
  ) {}

  /* ------------------------------ storefront ------------------------------ */

  public search(filter: ShopFilter): Promise<Page<Product>> {
    return this.products.search(filter);
  }

  public featured(limit: number): Promise<Product[]> {
    return this.products.listFeatured(limit);
  }

  public newest(limit: number): Promise<Product[]> {
    return this.products.listNew(limit);
  }

  public async getPublished(id: string): Promise<Product> {
    const product = await this.products.findById(id);
    if (!product?.published) {
      throw new EntityNotFoundError('Product', id);
    }
    return product;
  }

  /* -------------------------------- back office ------------------------------- */

  public listPage(request: PageRequest, filter: ProductListFilter): Promise<Page<Product>> {
    return this.products.list(request, filter);
  }

  public async get(id: string): Promise<Product> {
    const product = await this.products.findById(id);
    if (!product) {
      throw new EntityNotFoundError('Product', id);
    }
    return product;
  }

  public async create(input: ProductInput, actor: string): Promise<Product> {
    await this.assertValid(input);
    return this.products.create(input, actor);
  }

  public async update(id: string, input: ProductInput, actor: string): Promise<Product> {
    await this.assertValid(input);
    const before = await this.get(id);
    const updated = await this.products.update(id, input, actor);
    if (!updated) {
      throw new EntityNotFoundError('Product', id);
    }
    await this.media.releaseUnused(this.imagesOf(before));
    return updated;
  }

  /**
   * Soft delete: orders keep referring to the product and its variants. Pictures that past orders
   * still show stay on disk (they are protected by the order lines); the rest are freed.
   */
  public async remove(id: string, actor: string): Promise<void> {
    const before = await this.get(id);
    if (!(await this.products.delete(id, actor))) {
      throw new EntityNotFoundError('Product', id);
    }
    await this.media.releaseUnused(this.imagesOf(before));
  }

  public variantOptions(query: string): Promise<VariantOption[]> {
    return this.products.findVariantOptions(query, VARIANT_OPTIONS_LIMIT);
  }

  private imagesOf(product: Product): string[] {
    return [product.mainImage, ...product.variants.map((variant) => variant.image)];
  }

  private async assertValid(input: ProductInput): Promise<void> {
    if (!input.variants.length) {
      throw new BusinessRuleError('A product needs at least one variant', 'variant_required');
    }
    if (input.variants.some((variant) => variant.active && !variant.image)) {
      throw new BusinessRuleError('Active variants need an image', 'variant_image_required');
    }
    if (input.published && !input.variants[0].active) {
      throw new BusinessRuleError(
        'The main variant must be active to publish the product',
        'main_variant_inactive',
      );
    }
    const skus = input.variants.map((variant) => variant.sku.trim().toLowerCase());
    if (new Set(skus).size !== skus.length) {
      throw new BusinessRuleError('Variant SKUs must be unique', 'duplicate_sku');
    }

    const requested = [...new Set(input.categoryIds)];
    const existing = new Set(await this.categories.existingIds(requested));
    const missing = requested.filter((id) => !existing.has(id));
    if (missing.length) {
      throw new BusinessRuleError(`Unknown categories: ${missing.join(', ')}`, 'unknown_category');
    }
  }
}
