import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { Database } from '../../../database/database.service.js';
import { siteSettings } from '../../../database/schema.js';
import { SettingKey, SettingsRepository } from '../domain/settings.js';

@Injectable()
export class DrizzleSettingsRepository extends SettingsRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async findAll(): Promise<Map<string, string>> {
    const rows = await this.database.client.select().from(siteSettings);
    return new Map(rows.map((row) => [row.key, row.value]));
  }

  public async upsert(
    key: SettingKey,
    value: string,
    actor: string,
  ): Promise<void> {
    await this.database.client
      .insert(siteSettings)
      .values({ key, value, updatedBy: actor })
      .onConflictDoUpdate({
        target: siteSettings.key,
        set: { value, updatedBy: actor, updatedAt: new Date() },
      });
  }

  public async remove(key: SettingKey): Promise<void> {
    await this.database.client
      .delete(siteSettings)
      .where(eq(siteSettings.key, key));
  }
}
