import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PromotionsService } from './application/promotions.service.js';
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
  imports: [AuthModule],
  controllers: [
    AdminPromotersController,
    AdminPromoCodesController,
    AdminPromoRedemptionsController,
    AdminPromoterPayoutsController,
    ReferralsController,
  ],
  providers: [
    PromotionsService,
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
