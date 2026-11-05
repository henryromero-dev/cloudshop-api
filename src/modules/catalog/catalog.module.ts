import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { CategoriesService } from './application/categories.service.js';
import { ProductsService } from './application/products.service.js';
import { CategoryRepository } from './domain/category.js';
import { ProductRepository } from './domain/product.js';
import { DrizzleCategoryRepository } from './infrastructure/drizzle-category.repository.js';
import { DrizzleProductRepository } from './infrastructure/drizzle-product.repository.js';
import {
  AdminCategoriesController,
  CategoriesController,
} from './presentation/categories.controller.js';
import {
  AdminProductsController,
  AdminVariantsController,
  ProductsController,
} from './presentation/products.controller.js';

@Module({
  imports: [MediaModule],
  controllers: [
    CategoriesController,
    AdminCategoriesController,
    ProductsController,
    AdminProductsController,
    AdminVariantsController,
  ],
  providers: [
    CategoriesService,
    ProductsService,
    { provide: CategoryRepository, useClass: DrizzleCategoryRepository },
    { provide: ProductRepository, useClass: DrizzleProductRepository },
  ],
  exports: [ProductRepository, CategoryRepository],
})
export class CatalogModule {}
