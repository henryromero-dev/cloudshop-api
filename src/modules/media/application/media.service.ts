import { Injectable, Logger } from '@nestjs/common';
import { imageKeyFrom, imageUrlFor, isImageKey, newImageKey } from '../../../common/domain/media.js';
import { EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { FileStorage } from '../domain/file-storage.js';
import { ImageProcessor } from '../domain/image-processor.js';
import { MediaUsage } from '../domain/media-usage.js';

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
   * Failing to clean up never fails the caller: a leftover file is harmless, a failed request is not.
   */
  public async releaseUnused(urls: (string | null | undefined)[]): Promise<void> {
    const keys = new Set(urls.map(imageKeyFrom).filter((key): key is string => key !== null));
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
