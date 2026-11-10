import { Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import { Database } from '../../../database/database.service.js';
import { magazinePages } from '../../../database/schema.js';
import { MagazinePage, MagazinePageChanges, MagazineRepository } from '../domain/magazine-page.js';
import { PageDocument } from '../domain/page-document.js';

type PageRow = typeof magazinePages.$inferSelect;

const toDomain = (row: PageRow): MagazinePage => ({
  id: row.id,
  position: row.position,
  title: row.title,
  published: row.published,
  doc: row.doc as PageDocument,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  createdBy: row.createdBy,
  updatedBy: row.updatedBy,
});

const newestFirst = desc(magazinePages.createdAt);

@Injectable()
export class DrizzleMagazineRepository extends MagazineRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async listPublished(): Promise<MagazinePage[]> {
    const rows = await this.database.client
      .select()
      .from(magazinePages)
      .where(eq(magazinePages.published, true))
      .orderBy(newestFirst);
    return rows.map(toDomain);
  }

  public async listAll(): Promise<MagazinePage[]> {
    const rows = await this.database.client.select().from(magazinePages).orderBy(newestFirst);
    return rows.map(toDomain);
  }

  public async findById(id: string): Promise<MagazinePage | null> {
    const [row] = await this.database.client.select().from(magazinePages).where(eq(magazinePages.id, id)).limit(1);
    return row ? toDomain(row) : null;
  }

  public async create(title: string, doc: PageDocument, actor: string): Promise<MagazinePage> {
    const [last] = await this.database.client
      .select({ position: magazinePages.position })
      .from(magazinePages)
      .orderBy(desc(magazinePages.position))
      .limit(1);
    const [row] = await this.database.client
      .insert(magazinePages)
      .values({ title, doc, position: (last?.position ?? 0) + 1, createdBy: actor, updatedBy: actor })
      .returning();
    return toDomain(row);
  }

  public async update(id: string, changes: MagazinePageChanges, actor: string): Promise<MagazinePage | null> {
    const [row] = await this.database.client
      .update(magazinePages)
      .set({ ...changes, updatedBy: actor, updatedAt: new Date() })
      .where(eq(magazinePages.id, id))
      .returning();
    return row ? toDomain(row) : null;
  }

  public async delete(id: string): Promise<boolean> {
    const removed = await this.database.client
      .delete(magazinePages)
      .where(eq(magazinePages.id, id))
      .returning({ id: magazinePages.id });
    return removed.length > 0;
  }
}
