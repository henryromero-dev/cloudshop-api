import { Module } from '@nestjs/common';
import { AnalyticsService } from './application/analytics.service.js';
import { AnalyticsRepository } from './domain/analytics.js';
import { DrizzleAnalyticsRepository } from './infrastructure/drizzle-analytics.repository.js';
import { AdminAnalyticsController, AnalyticsController } from './presentation/analytics.controller.js';

@Module({
  controllers: [AnalyticsController, AdminAnalyticsController],
  providers: [AnalyticsService, { provide: AnalyticsRepository, useClass: DrizzleAnalyticsRepository }],
})
export class AnalyticsModule {}
