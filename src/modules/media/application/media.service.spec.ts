import { beforeEach, describe, expect, it } from 'vitest';
import { imageKeyFrom, imageUrlFor, newImageKey, newLibraryImageKey } from '../../../common/domain/media.js';
import { EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { FileStorage } from '../domain/file-storage.js';
import { ImageProcessor } from '../domain/image-processor.js';
import { MediaUsage } from '../domain/media-usage.js';
import { MediaService } from './media.service.js';

class MemoryStorage extends FileStorage {
  public readonly files = new Map<string, Buffer>();
  public readonly modified = new Map<string, Date>();
  public failOn: string | null = null;

  public async write(key: string, data: Buffer) {
    this.files.set(key, data);
  }
  public async read(key: string) {
    return this.files.get(key) ?? null;
  }
  public async remove(key: string) {
    if (key === this.failOn) throw new Error('disk error');
    this.files.delete(key);
  }
  public async list(prefix: string) {
    return [...this.files.entries()]
      .filter(([key]) => key.startsWith(`${prefix}/`))
      .map(([key, data]) => ({ key, bytes: data.length, modifiedAt: this.modified.get(key) ?? new Date(0) }));
  }
}

class UppercaseProcessor extends ImageProcessor {
  public sides: (number | undefined)[] = [];
  public async normalize(input: Buffer, maxSide?: number) {
    this.sides.push(maxSide);
    return Buffer.from(input.toString().toUpperCase());
  }
}

class FakeUsage extends MediaUsage {
  public readonly referenced = new Set<string>();
  public async isReferenced(key: string) {
    return this.referenced.has(key);
  }
}

describe('MediaService', () => {
  let storage: MemoryStorage;
  let usage: FakeUsage;
  let processor: UppercaseProcessor;
  let service: MediaService;

  beforeEach(() => {
    storage = new MemoryStorage();
    usage = new FakeUsage();
    processor = new UppercaseProcessor();
    service = new MediaService(storage, processor, usage);
  });

  it('stores the normalized bytes under a generated key and returns its public url', async () => {
    const { url } = await service.uploadImage(Buffer.from('raw'));

    const key = imageKeyFrom(url);
    expect(key).not.toBeNull();
    expect(storage.files.get(key as string)?.toString()).toBe('RAW');
  });

  it('keeps shop pictures at the default size and library pictures at 2400px', async () => {
    await service.uploadImage(Buffer.from('a'));
    await service.uploadToLibrary(Buffer.from('b'), 'photo.png');
    expect(processor.sides).toEqual([undefined, 2400]);
  });

  describe('library', () => {
    const store = (name: string, daysAgo = 0) => {
      const key = newLibraryImageKey(name);
      storage.files.set(key, Buffer.from('x'.repeat(daysAgo + 1)));
      storage.modified.set(key, new Date(Date.UTC(2026, 10, 20 - daysAgo)));
      return key;
    };
    const list = (query: Partial<{ q: string; from: Date; to: Date; page: number; pageSize: number }> = {}) =>
      service.listLibrary({ page: 1, pageSize: 50, ...query });
    const urls = (keys: string[]) => keys.map(imageUrlFor);

    it('stores a library picture in its own folder, named after the file', async () => {
      const { url } = await service.uploadToLibrary(Buffer.from('raw'), 'Summer Look.PNG');
      const key = imageKeyFrom(url) as string;
      expect(key).toMatch(/^library\/\d{4}\/\d{2}\/summer-look-[0-9a-f-]{36}\.webp$/);
      expect(storage.files.get(key)?.toString()).toBe('RAW');
    });

    it('lists only library pictures, never the ones of the shop or other files', async () => {
      const mine = store('look');
      storage.files.set(newImageKey(), Buffer.from('product photo'));
      storage.files.set('library/readme.txt', Buffer.from('x'));

      const page = await list();
      expect(page.total).toBe(1);
      expect(page.items.map((item) => item.url)).toEqual(urls([mine]));
    });

    it('lists the pictures newest first with their name, size and date', async () => {
      const oldest = store('oldest', 5);
      const newest = store('newest', 0);
      const middle = store('middle', 2);

      const page = await list();
      expect(page.items.map((item) => item.url)).toEqual(urls([newest, middle, oldest]));
      expect(page.items[0]).toMatchObject({ name: 'newest', bytes: 1, uploadedAt: new Date(Date.UTC(2026, 10, 20)) });
    });

    it('pages the list without repeating or skipping pictures', async () => {
      const keys = [0, 1, 2, 3, 4].map((day) => store(`p${day}`, day));
      const pages = await Promise.all([1, 2, 3].map((page) => list({ page, pageSize: 2 })));
      expect(pages.flatMap((page) => page.items.map((item) => item.url))).toEqual(urls(keys));
      expect(pages[2].items).toHaveLength(1);
      expect(pages[2].total).toBe(5);
    });

    it('finds pictures by name, ignoring case, accents and punctuation', async () => {
      const summer = store('Summer Look.png', 1);
      const winter = store('Año nuevo.jpg', 2);
      store('Other', 3);

      expect((await list({ q: 'SUMMER' })).items.map((item) => item.url)).toEqual(urls([summer]));
      expect((await list({ q: 'summer lo' })).items.map((item) => item.url)).toEqual(urls([summer]));
      expect((await list({ q: 'ano' })).items.map((item) => item.url)).toEqual(urls([winter]));
      expect((await list({ q: '!!' })).total).toBe(3);
      expect((await list({ q: 'nothing like it' })).total).toBe(0);
    });

    it('finds pictures by date range, both ends included', async () => {
      const keys = [5, 3, 1, 0].map((day) => store(`d${day}`, day));
      const day = (daysAgo: number) => new Date(Date.UTC(2026, 10, 20 - daysAgo));

      expect((await list({ from: day(3), to: day(1) })).items.map((item) => item.url)).toEqual(urls([keys[2], keys[1]]));
      expect((await list({ from: day(1) })).total).toBe(2);
      expect((await list({ to: day(4) })).total).toBe(1);
    });

    it('combines the name with the dates', async () => {
      store('look one', 5);
      const recent = store('look two', 0);
      store('other', 0);
      const found = await list({ q: 'look', from: new Date(Date.UTC(2026, 10, 19)) });
      expect(found.items.map((item) => item.url)).toEqual(urls([recent]));
    });

    it('never removes a library picture on its own, even when nothing uses it', async () => {
      const kept = store('keep me');
      const shop = newImageKey();
      storage.files.set(shop, Buffer.from('x'));

      await service.releaseUnused([imageUrlFor(kept), imageUrlFor(shop)]);
      expect(storage.files.has(kept)).toBe(true);
      expect(storage.files.has(shop)).toBe(false);
    });
  });

  it('serves stored images and treats unknown or malformed keys as not found', async () => {
    const key = newImageKey();
    storage.files.set(key, Buffer.from('x'));

    expect((await service.readImage(key)).toString()).toBe('x');
    await expect(service.readImage(newImageKey())).rejects.toBeInstanceOf(EntityNotFoundError);
    await expect(service.readImage('../../.env')).rejects.toBeInstanceOf(EntityNotFoundError);
  });

  it('deletes only the images that nothing references anymore', async () => {
    const orphan = newImageKey();
    const inUse = newImageKey();
    storage.files.set(orphan, Buffer.from('a'));
    storage.files.set(inUse, Buffer.from('b'));
    usage.referenced.add(inUse);

    await service.releaseUnused([imageUrlFor(orphan), imageUrlFor(inUse), imageUrlFor(orphan)]);

    expect(storage.files.has(orphan)).toBe(false);
    expect(storage.files.has(inUse)).toBe(true);
  });

  it('ignores external urls, assets, empty values and nulls', async () => {
    const key = newImageKey();
    storage.files.set(key, Buffer.from('a'));

    await service.releaseUnused(['https://cdn.example.com/a.webp', 'assets/x.png', '', null, undefined]);

    expect(storage.files.has(key)).toBe(true);
  });

  it('never fails the caller when a file cannot be removed, and keeps cleaning the rest', async () => {
    const broken = newImageKey();
    const fine = newImageKey();
    storage.files.set(broken, Buffer.from('a'));
    storage.files.set(fine, Buffer.from('b'));
    storage.failOn = broken;

    await expect(service.releaseUnused([imageUrlFor(broken), imageUrlFor(fine)])).resolves.toBeUndefined();
    expect(storage.files.has(fine)).toBe(false);
  });
});
