import { Module } from '@nestjs/common';
import { DashboardRepository } from './domain/dashboard.js';
import { DrizzleDashboardRepository } from './infrastructure/drizzle-dashboard.repository.js';
import { DashboardController } from './presentation/dashboard.controller.js';

@Module({
  controllers: [DashboardController],
  providers: [{ provide: DashboardRepository, useClass: DrizzleDashboardRepository }],
})
export class DashboardModule {}
