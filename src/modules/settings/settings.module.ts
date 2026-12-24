import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { SettingsService } from './application/settings.service.js';
import {
  DEFAULT_SHIPPING_POLICY,
  SettingsRepository,
  ShippingPolicy,
} from './domain/settings.js';
import { DrizzleSettingsRepository } from './infrastructure/drizzle-settings.repository.js';
import { AdminSettingsController } from './presentation/settings.controller.js';

@Module({
  controllers: [AdminSettingsController],
  providers: [
    SettingsService,
    { provide: SettingsRepository, useClass: DrizzleSettingsRepository },
    {
      provide: DEFAULT_SHIPPING_POLICY,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): ShippingPolicy => ({
        rates: [],
        overCost: config.get('FLAT_SHIPPING_COST', { infer: true }),
        freeFromEnabled: true,
        freeFrom: config.get('FREE_SHIPPING_THRESHOLD', { infer: true }),
      }),
    },
  ],
  exports: [SettingsService],
})
export class SettingsModule {}
