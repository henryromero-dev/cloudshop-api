import { Injectable, Logger } from '@nestjs/common';
import {
  imageKeyFrom,
  imageUrlFor,
  isImageKey,
  isLibraryKey,
  libraryNameOf,
  newImageKey,
  newLibraryImageKey,
  slugify,
} from '../../../common/domain/media.js';
import { Page, PageRequest, offsetOf } from '../../../common/domain/page.js';
import { EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { FileStorage } from '../domain/file-storage.js';
import { ImageProcessor } from '../domain/image-processor.js';
import { MediaUsage } from '../domain/media-usage.js';

export interface LibraryImage {
  url: string;
  name: string | null;
  bytes: number;
  uploadedAt: Date;
}

export interface LibraryQuery extends PageRequest {
  q?: string;
  from?: Date;
  to?: Date;
}

const LIBRARY_MAX_SIDE_PX = 2400;

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    private readonly storage: FileStorage,
    private readonly processor: ImageProcessor,
    private readonly usage: MediaUsage,
  ) {}

  public async uploadImage(data: Buffer): Promise<{ url: string }> {
    const normalized = await this.processor.normalize(data);
    const key = newImageKey();
    await this.storage.write(key, normalized);
    return { url: imageUrlFor(key) };
  }

  public async uploadToLibrary(data: Buffer, originalName: string): Promise<{ url: string }> {
    const normalized = await this.processor.normalize(data, LIBRARY_MAX_SIDE_PX);
    const key = newLibraryImageKey(originalName);
    await this.storage.write(key, normalized);
    return { url: imageUrlFor(key) };
  }

  public async listLibrary(query: LibraryQuery): Promise<Page<LibraryImage>> {
    const needle = slugify(query.q ?? '');
    const files = (await this.storage.list('library'))
      .filter((file) => isLibraryKey(file.key))
      .filter((file) => !needle || (libraryNameOf(file.key) ?? '').replaceAll(' ', '-').includes(needle))
      .filter((file) => !query.from || file.modifiedAt >= query.from)
      .filter((file) => !query.to || file.modifiedAt <= query.to);
    files.sort((a, b) => b.modifiedAt.getTime() - a.modifiedAt.getTime());
    const items = files.slice(offsetOf(query), offsetOf(query) + query.pageSize).map((file) => ({
      url: imageUrlFor(file.key),
      name: libraryNameOf(file.key),
      bytes: file.bytes,
      uploadedAt: file.modifiedAt,
    }));
    return { items, total: files.length, page: query.page, pageSize: query.pageSize };
  }

  public async readImage(key: string): Promise<Buffer> {
    const data = isImageKey(key) ? await this.storage.read(key) : null;
    if (!data) {
      throw new EntityNotFoundError('Image');
    }
    return data;
  }

  /**
   * Deletes the stored images behind the given urls that nothing references anymore. Call it *after* the change that
   * detached them has been committed. Order item snapshots count as references, so history keeps its pictures.
   * Library pictures are never touched: they are kept to be used again.
   * Failing to clean up never fails the caller: a leftover file is harmless, a failed request is not.
   */
  public async releaseUnused(urls: (string | null | undefined)[]): Promise<void> {
    const keys = new Set(urls.map(imageKeyFrom).filter((key): key is string => key !== null && !isLibraryKey(key)));
    for (const key of keys) {
      try {
        if (!(await this.usage.isReferenced(key))) {
          await this.storage.remove(key);
        }
      } catch (error) {
        this.logger.warn(`Could not clean up ${key}: ${String(error)}`);
      }
    }
  }
}
