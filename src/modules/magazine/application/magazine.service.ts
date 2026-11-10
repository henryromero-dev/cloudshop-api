import { Injectable } from '@nestjs/common';
import { EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { MediaService } from '../../media/application/media.service.js';
import { HtmlSanitizer, MagazinePage, MagazinePageChanges, MagazineRepository } from '../domain/magazine-page.js';
import { PageDocument, emptyPageDocument, imageUrlsOf, parsePageDocument } from '../domain/page-document.js';

export interface PageUpdate {
  title?: string;
  published?: boolean;
  doc?: unknown;
}

@Injectable()
export class MagazineService {
  constructor(
    private readonly pages: MagazineRepository,
    private readonly sanitizer: HtmlSanitizer,
    private readonly media: MediaService,
  ) {}

  public listPublished(): Promise<MagazinePage[]> {
    return this.pages.listPublished();
  }

  public listAll(): Promise<MagazinePage[]> {
    return this.pages.listAll();
  }

  public async get(id: string): Promise<MagazinePage> {
    const page = await this.pages.findById(id);
    if (!page) {
      throw new EntityNotFoundError('Magazine page', id);
    }
    return page;
  }

  public create(title: string, actor: string): Promise<MagazinePage> {
    return this.pages.create(title, emptyPageDocument(), actor);
  }

  public async update(id: string, input: PageUpdate, actor: string): Promise<MagazinePage> {
    const before = await this.get(id);
    const changes: MagazinePageChanges = { title: input.title, published: input.published };
    if (input.doc !== undefined) {
      changes.doc = this.clean(parsePageDocument(input.doc));
    }
    const updated = await this.pages.update(id, changes, actor);
    if (!updated) {
      throw new EntityNotFoundError('Magazine page', id);
    }
    if (changes.doc) {
      const kept = new Set(imageUrlsOf(changes.doc));
      await this.media.releaseUnused(imageUrlsOf(before.doc).filter((url) => !kept.has(url)));
    }
    return updated;
  }

  public async remove(id: string): Promise<void> {
    const before = await this.get(id);
    if (!(await this.pages.delete(id))) {
      throw new EntityNotFoundError('Magazine page', id);
    }
    await this.media.releaseUnused(imageUrlsOf(before.doc));
  }

  private clean(doc: PageDocument): PageDocument {
    return {
      ...doc,
      elements: doc.elements.map((element) =>
        element.type === 'text' ? { ...element, html: this.sanitizer.sanitizeRichText(element.html) } : element,
      ),
    };
  }
}
