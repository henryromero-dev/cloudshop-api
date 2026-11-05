import { Module } from '@nestjs/common';
import { ContentService } from './application/content.service.js';
import { ContentRepository } from './domain/content.js';
import { DrizzleContentRepository } from './infrastructure/drizzle-content.repository.js';
import {
  AdminContentController,
  ContentController,
} from './presentation/content.controller.js';

@Module({
  controllers: [ContentController, AdminContentController],
  providers: [
    ContentService,
    { provide: ContentRepository, useClass: DrizzleContentRepository },
  ],
})
export class ContentModule {}
