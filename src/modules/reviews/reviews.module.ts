import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { ReviewsService } from './application/reviews.service.js';
import { ReviewRepository } from './domain/review.js';
import { DrizzleReviewRepository } from './infrastructure/drizzle-review.repository.js';
import { AdminReviewsController, OrderReviewsController, ReviewsController } from './presentation/reviews.controller.js';

@Module({
  imports: [CatalogModule, OrdersModule],
  controllers: [ReviewsController, OrderReviewsController, AdminReviewsController],
  providers: [ReviewsService, { provide: ReviewRepository, useClass: DrizzleReviewRepository }],
})
export class ReviewsModule {}
