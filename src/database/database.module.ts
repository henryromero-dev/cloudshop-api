import { Global, Module } from '@nestjs/common';
import { UnitOfWork } from '../common/domain/unit-of-work.js';
import { Database } from './database.service.js';
import { DrizzleUnitOfWork } from './drizzle-unit-of-work.js';

@Global()
@Module({
  providers: [Database, { provide: UnitOfWork, useClass: DrizzleUnitOfWork }],
  exports: [Database, UnitOfWork],
})
export class DatabaseModule {}
