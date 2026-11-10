import { PageDocument } from './page-document.js';

export interface MagazinePage {
  id: string;
  position: number;
  title: string;
  published: boolean;
  doc: PageDocument;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
  updatedBy: string;
}

export interface MagazinePageChanges {
  title?: string;
  published?: boolean;
  doc?: PageDocument;
}

export abstract class MagazineRepository {
  public abstract listPublished(): Promise<MagazinePage[]>;
  public abstract listAll(): Promise<MagazinePage[]>;
  public abstract findById(id: string): Promise<MagazinePage | null>;
  public abstract create(title: string, doc: PageDocument, actor: string): Promise<MagazinePage>;
  public abstract update(id: string, changes: MagazinePageChanges, actor: string): Promise<MagazinePage | null>;
  public abstract delete(id: string): Promise<boolean>;
}

export abstract class HtmlSanitizer {
  public abstract sanitizeRichText(html: string): string;
}
