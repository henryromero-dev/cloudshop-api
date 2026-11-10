import { Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { UnsupportedFileError } from '../../../common/errors/domain.errors.js';
import { ImageProcessor } from '../domain/image-processor.js';

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif']);
export const DEFAULT_MAX_SIDE_PX = 1600;
const MAX_INPUT_PIXELS = 40_000_000;
const WEBP_QUALITY = 82;

@Injectable()
export class SharpImageProcessor extends ImageProcessor {
  public async normalize(input: Buffer, maxSide: number = DEFAULT_MAX_SIDE_PX): Promise<Buffer> {
    try {
      const image = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' });
      const { format } = await image.metadata();
      if (!format || !ALLOWED_FORMATS.has(format)) {
        throw new UnsupportedFileError('Only JPEG, PNG, WebP and GIF images are accepted');
      }
      return await image
        .rotate()
        .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: WEBP_QUALITY })
        .toBuffer();
    } catch (error) {
      if (error instanceof UnsupportedFileError) {
        throw error;
      }
      throw new UnsupportedFileError('The file is corrupt or is not a supported image');
    }
  }
}
