import { beforeEach, describe, expect, it } from 'vitest';
import { imageKeyFrom, imageUrlFor, newImageKey } from '../../../common/domain/media.js';
import { EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { FileStorage } from '../domain/file-storage.js';
import { ImageProcessor } from '../domain/image-processor.js';
import { MediaUsage } from '../domain/media-usage.js';
import { MediaService } from './media.service.js';

class MemoryStorage extends FileStorage {
  public readonly files = new Map<string, Buffer>();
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
}

class UppercaseProcessor extends ImageProcessor {
  public async normalize(input: Buffer) {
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
  let service: MediaService;

  beforeEach(() => {
    storage = new MemoryStorage();
    usage = new FakeUsage();
    service = new MediaService(storage, new UppercaseProcessor(), usage);
  });

  it('stores the normalized bytes under a generated key and returns its public url', async () => {
    const { url } = await service.uploadImage(Buffer.from('raw'));

    const key = imageKeyFrom(url);
    expect(key).not.toBeNull();
    expect(storage.files.get(key as string)?.toString()).toBe('RAW');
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
