import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { UnsupportedFileError } from '../../../common/errors/domain.errors.js';
import { SharpImageProcessor } from './sharp-image-processor.js';

const processor = new SharpImageProcessor();
const solid = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: '#e6177e' } });

describe('SharpImageProcessor', () => {
  it.each([
    ['png', () => solid(100, 80).png().toBuffer()],
    ['jpeg', () => solid(100, 80).jpeg().toBuffer()],
    ['webp', () => solid(100, 80).webp().toBuffer()],
    ['gif', () => solid(100, 80).gif().toBuffer()],
  ])('turns a %s into a WebP', async (_name, make) => {
    const output = await processor.normalize(await make());
    expect((await sharp(output).metadata()).format).toBe('webp');
  });

  it('shrinks big pictures to 1600px on the longest side and never enlarges small ones', async () => {
    const big = await sharp(await processor.normalize(await solid(4000, 1000).png().toBuffer())).metadata();
    expect([big.width, big.height]).toEqual([1600, 400]);

    const small = await sharp(await processor.normalize(await solid(120, 60).png().toBuffer())).metadata();
    expect([small.width, small.height]).toEqual([120, 60]);
  });

  it('keeps a bigger size when it is asked for, and still never enlarges', async () => {
    const wide = await sharp(await processor.normalize(await solid(4000, 1000).png().toBuffer(), 2400)).metadata();
    expect([wide.width, wide.height]).toEqual([2400, 600]);

    const small = await sharp(await processor.normalize(await solid(120, 60).png().toBuffer(), 2400)).metadata();
    expect([small.width, small.height]).toEqual([120, 60]);
  });

  it('applies the EXIF orientation and strips the metadata', async () => {
    const rotated = await solid(200, 100).jpeg().withMetadata({ orientation: 6 }).toBuffer();

    const output = await sharp(await processor.normalize(rotated)).metadata();
    expect([output.width, output.height]).toEqual([100, 200]);
    expect(output.exif).toBeUndefined();
  });

  it('rejects SVG (scriptable), text and corrupt files', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="5" height="5"/>');
    for (const input of [svg, Buffer.from('plain text'), Buffer.alloc(0), Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])]) {
      await expect(processor.normalize(input)).rejects.toBeInstanceOf(UnsupportedFileError);
    }
  });
});
