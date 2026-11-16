import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { WishlistService } from './application/wishlist.service.js';
import { WishlistRepository } from './domain/wishlist.js';
import { DrizzleWishlistRepository } from './infrastructure/drizzle-wishlist.repository.js';
import { WishlistController } from './presentation/wishlist.controller.js';

@Module({
  imports: [CatalogModule],
  controllers: [WishlistController],
  providers: [WishlistService, { provide: WishlistRepository, useClass: DrizzleWishlistRepository }],
})
export class WishlistModule {}
