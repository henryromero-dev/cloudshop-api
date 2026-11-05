import { Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { Database } from '../../../database/database.service.js';
import { siteContent } from '../../../database/schema.js';
import {
  ContentEntry,
  ContentKey,
  ContentLanguage,
  ContentRepository,
} from '../domain/content.js';

@Injectable()
export class DrizzleContentRepository extends ContentRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async findAll(): Promise<ContentEntry[]> {
    const rows = await this.database.client.select().from(siteContent);
    return rows.map((row) => ({
      key: row.key as ContentKey,
      lang: row.lang as ContentLanguage,
      value: row.value,
    }));
  }

  public async upsert(entry: ContentEntry, actor: string): Promise<void> {
    await this.database.client
      .insert(siteContent)
      .values({ ...entry, updatedBy: actor })
      .onConflictDoUpdate({
        target: [siteContent.key, siteContent.lang],
        set: { value: entry.value, updatedBy: actor, updatedAt: new Date() },
      });
  }

  public async remove(key: ContentKey, lang: ContentLanguage): Promise<void> {
    await this.database.client
      .delete(siteContent)
      .where(and(eq(siteContent.key, key), eq(siteContent.lang, lang)));
  }
}
