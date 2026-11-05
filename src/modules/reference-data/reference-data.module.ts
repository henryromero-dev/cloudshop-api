import { Module } from '@nestjs/common';
import { ReferenceDataRepository } from './domain/reference-data.js';
import { DrizzleReferenceDataRepository } from './infrastructure/drizzle-reference-data.repository.js';
import { ReferenceDataController } from './presentation/reference-data.controller.js';

@Module({
  controllers: [ReferenceDataController],
  providers: [{ provide: ReferenceDataRepository, useClass: DrizzleReferenceDataRepository }],
  exports: [ReferenceDataRepository],
})
export class ReferenceDataModule {}
