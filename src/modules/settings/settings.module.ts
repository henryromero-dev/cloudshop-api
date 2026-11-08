import { Module } from '@nestjs/common';
import { SettingsService } from './application/settings.service.js';
import { SettingsRepository } from './domain/settings.js';
import { DrizzleSettingsRepository } from './infrastructure/drizzle-settings.repository.js';
import { AdminSettingsController } from './presentation/settings.controller.js';

@Module({
  controllers: [AdminSettingsController],
  providers: [
    SettingsService,
    { provide: SettingsRepository, useClass: DrizzleSettingsRepository },
  ],
  exports: [SettingsService],
})
export class SettingsModule {}
