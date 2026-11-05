import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../common/domain/unit-of-work.js';
import { Database } from './database.service.js';

@Injectable()
export class DrizzleUnitOfWork extends UnitOfWork {
  constructor(private readonly database: Database) {
    super();
  }

  public run<T>(work: () => Promise<T>): Promise<T> {
    return this.database.transaction(work);
  }
}
