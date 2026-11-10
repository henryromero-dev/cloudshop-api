import { beforeEach, describe, expect, it } from 'vitest';
import { imageUrlFor, newImageKey } from '../../../common/domain/media.js';
import { BusinessRuleError, EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { MediaService } from '../../media/application/media.service.js';
import { HtmlSanitizer, MagazinePage, MagazinePageChanges, MagazineRepository } from '../domain/magazine-page.js';
import { PageDocument, emptyPageDocument } from '../domain/page-document.js';
import { MagazineService } from './magazine.service.js';

class MemoryRepository extends MagazineRepository {
  public pages: MagazinePage[] = [];
  private counter = 0;

  private newestFirst() {
    return structuredClone([...this.pages].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()));
  }

  public async listPublished() {
    return this.newestFirst().filter((page) => page.published);
  }
  public async listAll() {
    return this.newestFirst();
  }
  public async findById(id: string) {
    const page = this.pages.find((candidate) => candidate.id === id);
    return page ? structuredClone(page) : null;
  }
  public async create(title: string, doc: PageDocument, actor: string) {
    this.counter += 1;
    const page: MagazinePage = {
      id: `00000000-0000-4000-8000-${String(this.counter).padStart(12, '0')}`,
      position: this.pages.length + 1,
      title,
      published: false,
      doc,
      createdAt: new Date(Date.now() + this.counter),
      updatedAt: new Date(),
      createdBy: actor,
      updatedBy: actor,
    };
    this.pages.push(page);
    return structuredClone(page);
  }
  public async update(id: string, changes: MagazinePageChanges, actor: string) {
    const page = this.pages.find((candidate) => candidate.id === id);
    if (!page) return null;
    for (const [key, value] of Object.entries(changes)) {
      if (value !== undefined) (page as unknown as Record<string, unknown>)[key] = value;
    }
    page.updatedBy = actor;
    return structuredClone(page);
  }
  public async delete(id: string) {
    const before = this.pages.length;
    this.pages = this.pages.filter((page) => page.id !== id);
    return this.pages.length < before;
  }
}

class UppercaseSanitizer extends HtmlSanitizer {
  public sanitizeRichText(html: string) {
    return html.toUpperCase();
  }
}

class FakeMedia {
  public released: string[] = [];
  public async releaseUnused(urls: string[]) {
    this.released.push(...urls);
  }
}

const frame = { x: 0, y: 0, w: 10, h: 10, rotation: 0, opacity: 1, locked: false, hidden: false };
const textElement = (id: string, html: string) => ({
  ...frame,
  id,
  type: 'text',
  html,
  fontFamily: 'Georgia',
  fontSize: 4,
  color: '#000000',
  align: 'left',
  lineHeight: 1.2,
  letterSpacing: 0,
});
const imageElement = (id: string, url: string) => ({ ...frame, id, type: 'image', url, alt: '', fit: 'cover', radius: 0 });

describe('MagazineService', () => {
  let repository: MemoryRepository;
  let media: FakeMedia;
  let service: MagazineService;

  beforeEach(() => {
    repository = new MemoryRepository();
    media = new FakeMedia();
    service = new MagazineService(repository, new UppercaseSanitizer(), media as unknown as MediaService);
  });

  it('creates empty draft pages', async () => {
    const page = await service.create('Cover', 'admin');
    expect(page.published).toBe(false);
    expect(page.doc).toEqual(emptyPageDocument());
  });

  it('lists the newest page first, for the back office and for visitors', async () => {
    const oldest = await service.create('Oldest', 'admin');
    const middle = await service.create('Middle', 'admin');
    const newest = await service.create('Newest', 'admin');
    for (const page of [oldest, middle, newest]) {
      await service.update(page.id, { published: true }, 'admin');
    }
    expect((await service.listAll()).map((page) => page.title)).toEqual(['Newest', 'Middle', 'Oldest']);
    expect((await service.listPublished()).map((page) => page.title)).toEqual(['Newest', 'Middle', 'Oldest']);
  });

  it('only shows published pages to visitors', async () => {
    const page = await service.create('Cover', 'admin');
    await service.create('Draft', 'admin');
    await service.update(page.id, { published: true }, 'admin');
    expect((await service.listPublished()).map((published) => published.title)).toEqual(['Cover']);
  });

  it('sanitizes the rich text of every text element before saving', async () => {
    const page = await service.create('Cover', 'admin');
    const doc = { ...emptyPageDocument(), elements: [textElement('a', '<p>hi</p>')] };
    const saved = await service.update(page.id, { doc }, 'admin');
    expect(saved.doc.elements[0]).toMatchObject({ html: '<P>HI</P>' });
  });

  it('refuses an invalid canvas and keeps the saved one', async () => {
    const page = await service.create('Cover', 'admin');
    await expect(service.update(page.id, { doc: { version: 1 } }, 'admin')).rejects.toBeInstanceOf(BusinessRuleError);
    expect((await service.get(page.id)).doc).toEqual(emptyPageDocument());
  });

  it('frees only the pictures the page stopped using', async () => {
    const kept = imageUrlFor(newImageKey());
    const dropped = imageUrlFor(newImageKey());
    const page = await service.create('Cover', 'admin');
    await service.update(page.id, { doc: { ...emptyPageDocument(), elements: [imageElement('a', kept), imageElement('b', dropped)] } }, 'admin');
    media.released = [];

    await service.update(page.id, { doc: { ...emptyPageDocument(), elements: [imageElement('a', kept)] } }, 'admin');
    expect(media.released).toEqual([dropped]);
  });

  it('does not touch pictures when only the title changes', async () => {
    const page = await service.create('Cover', 'admin');
    await service.update(page.id, { title: 'New' }, 'admin');
    expect(media.released).toEqual([]);
  });

  it('frees the pictures of a deleted page', async () => {
    const url = imageUrlFor(newImageKey());
    const page = await service.create('One', 'admin');
    await service.update(page.id, { doc: { ...emptyPageDocument(), elements: [imageElement('a', url)] } }, 'admin');
    media.released = [];

    await service.remove(page.id);
    expect(media.released).toEqual([url]);
    expect(await service.listAll()).toEqual([]);
  });

  it('answers not found for a page that does not exist', async () => {
    await expect(service.get('00000000-0000-4000-8000-00000000ffff')).rejects.toBeInstanceOf(EntityNotFoundError);
    await expect(service.remove('00000000-0000-4000-8000-00000000ffff')).rejects.toBeInstanceOf(EntityNotFoundError);
  });
});
