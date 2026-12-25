import { Module } from '@nestjs/common';
import { MrwAgenciesService } from './application/mrw-agencies.service.js';
import { MrwAgencyGateway } from './domain/mrw-agency.js';
import { ReferenceDataRepository } from './domain/reference-data.js';
import { DrizzleReferenceDataRepository } from './infrastructure/drizzle-reference-data.repository.js';
import { MrwHttpAgencyGateway } from './infrastructure/mrw-http-agency.gateway.js';
import { ReferenceDataController } from './presentation/reference-data.controller.js';

@Module({
  controllers: [ReferenceDataController],
  providers: [
    { provide: ReferenceDataRepository, useClass: DrizzleReferenceDataRepository },
    { provide: MrwAgencyGateway, useClass: MrwHttpAgencyGateway },
    MrwAgenciesService,
  ],
  exports: [ReferenceDataRepository, MrwAgenciesService],
})
export class ReferenceDataModule {}
