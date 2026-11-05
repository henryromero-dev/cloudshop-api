import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { CartService } from './application/cart.service.js';
import { CartRepository } from './domain/cart.js';
import { DrizzleCartRepository } from './infrastructure/drizzle-cart.repository.js';
import { CartController } from './presentation/cart.controller.js';

@Module({
  imports: [CatalogModule],
  controllers: [CartController],
  providers: [CartService, { provide: CartRepository, useClass: DrizzleCartRepository }],
})
export class CartModule {}
