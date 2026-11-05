import { Injectable } from '@nestjs/common';
import { asc } from 'drizzle-orm';
import { Database } from '../../../database/database.service.js';
import { colors, genders, sizes } from '../../../database/schema.js';
import { Color, Gender, ReferenceDataRepository, Size } from '../domain/reference-data.js';

@Injectable()
export class DrizzleReferenceDataRepository extends ReferenceDataRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public listColors(): Promise<Color[]> {
    return this.database.client.select().from(colors).orderBy(asc(colors.name));
  }

  public listSizes(): Promise<Size[]> {
    return this.database.client
      .select({ id: sizes.id, name: sizes.name, code: sizes.code })
      .from(sizes)
      .orderBy(asc(sizes.sortOrder));
  }

  public listGenders(): Promise<Gender[]> {
    return this.database.client.select().from(genders).orderBy(asc(genders.name));
  }
}
