import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { AuthModule } from '../auth/auth.module.js';
import { MailModule } from '../mail/mail.module.js';
import { PromoterNotificationsService } from './application/promoter-notifications.service.js';
import { PromotionsService } from './application/promotions.service.js';
import { PROMOTIONS_STOREFRONT_URL } from './domain/promoter-notification.js';
import {
  PromoCodeRepository,
  PromoRedemptionRepository,
  PromoterPayoutRepository,
  PromoterRepository,
} from './domain/promotion.js';
import {
  DrizzlePromoCodeRepository,
  DrizzlePromoRedemptionRepository,
  DrizzlePromoterPayoutRepository,
  DrizzlePromoterRepository,
} from './infrastructure/drizzle-promotions.repository.js';
import {
  AdminPromoCodesController,
  AdminPromoRedemptionsController,
  AdminPromoterPayoutsController,
  AdminPromotersController,
} from './presentation/admin-promotions.controller.js';
import { ReferralsController } from './presentation/referrals.controller.js';

@Module({
  imports: [AuthModule, MailModule],
  controllers: [
    AdminPromotersController,
    AdminPromoCodesController,
    AdminPromoRedemptionsController,
    AdminPromoterPayoutsController,
    ReferralsController,
  ],
  providers: [
    PromoterNotificationsService,
    PromotionsService,
    {
      provide: PROMOTIONS_STOREFRONT_URL,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): string =>
        config.get('STOREFRONT_URL', { infer: true }),
    },
    { provide: PromoterRepository, useClass: DrizzlePromoterRepository },
    { provide: PromoCodeRepository, useClass: DrizzlePromoCodeRepository },
    {
      provide: PromoRedemptionRepository,
      useClass: DrizzlePromoRedemptionRepository,
    },
    {
      provide: PromoterPayoutRepository,
      useClass: DrizzlePromoterPayoutRepository,
    },
  ],
  exports: [PromotionsService],
})
export class PromotionsModule {}
