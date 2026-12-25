import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { DomainErrorFilter } from './common/errors/domain-error.filter.js';
import { validateEnv } from './config/env.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { MediaModule } from './modules/media/media.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CartModule } from './modules/cart/cart.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { ContentModule } from './modules/content/content.module.js';
import { MagazineModule } from './modules/magazine/magazine.module.js';
import { SettingsModule } from './modules/settings/settings.module.js';
import { CustomersModule } from './modules/customers/customers.module.js';
import { AnalyticsModule } from './modules/analytics/analytics.module.js';
import { DashboardModule } from './modules/dashboard/dashboard.module.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { ProfileModule } from './modules/profile/profile.module.js';
import { PromotionsModule } from './modules/promotions/promotions.module.js';
import { WishlistModule } from './modules/wishlist/wishlist.module.js';
import { ReviewsModule } from './modules/reviews/reviews.module.js';
import { ReferenceDataModule } from './modules/reference-data/reference-data.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnv,
      envFilePath: [`.env.${process.env.NODE_ENV ?? 'development'}`, '.env'],
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    DatabaseModule,
    AuthModule,
    ReferenceDataModule,
    MediaModule,
    CatalogModule,
    CartModule,
    ContentModule,
    MagazineModule,
    SettingsModule,
    ReviewsModule,
    WishlistModule,
    CustomersModule,
    PromotionsModule,
    OrdersModule,
    ProfileModule,
    DashboardModule,
    AnalyticsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: DomainErrorFilter },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
  ],
})
export class AppModule {}
