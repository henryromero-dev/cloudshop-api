import { describe, expect, it } from 'vitest';
import {
  imageKeyFrom,
  imageUrlFor,
  isImageKey,
  isLibraryKey,
  libraryNameOf,
  newImageKey,
  newLibraryImageKey,
  slugify,
} from './media.js';

describe('media keys', () => {
  it('generates unguessable keys of the expected shape, never from user input', () => {
    const key = newImageKey(new Date('2026-03-09T10:00:00Z'));

    expect(key).toMatch(/^images\/2026\/03\/[0-9a-f-]{36}\.webp$/);
    expect(isImageKey(key)).toBe(true);
    expect(newImageKey()).not.toBe(newImageKey());
  });

  describe('library keys', () => {
    it('keep a clean version of the name before the unguessable part', () => {
      const key = newLibraryImageKey('Summer Look.PNG', new Date('2026-03-09T10:00:00Z'));
      expect(key).toMatch(/^library\/2026\/03\/summer-look-[0-9a-f-]{36}\.webp$/);
      expect(isImageKey(key)).toBe(true);
      expect(isLibraryKey(key)).toBe(true);
      expect(libraryNameOf(key)).toBe('summer look');
    });

    it('work without a name and never confuse a shop key with a library one', () => {
      const key = newLibraryImageKey('???.png');
      expect(key).toMatch(/^library\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.webp$/);
      expect(libraryNameOf(key)).toBeNull();
      expect(isLibraryKey(newImageKey())).toBe(false);
      expect(libraryNameOf(newImageKey())).toBeNull();
    });

    it('round-trip through their public url and are recognized as local images', () => {
      const key = newLibraryImageKey('look.png');
      expect(imageUrlFor(key)).toBe(`/api/media/${key}`);
      expect(imageKeyFrom(imageUrlFor(key))).toBe(key);
    });

    it('refuse anything that tries to climb out of the folder or is not a real key', () => {
      expect(imageKeyFrom('/api/media/library/../../.env')).toBeNull();
      expect(imageKeyFrom('/api/media/library/2026/03/..%2F..%2Fx-00000000-0000-4000-8000-000000000000.webp')).toBeNull();
      expect(imageKeyFrom('/api/media/library/2026/03/Look-00000000-0000-4000-8000-000000000000.webp')).toBeNull();
      expect(imageKeyFrom('/api/media/library/2026/03/not-a-uuid.webp')).toBeNull();
    });
  });

  describe('slugify', () => {
    it('keeps lower case letters and digits joined by single dashes', () => {
      expect(slugify('Summer Look.PNG')).toBe('summer-look');
      expect(slugify('  --Hello,   World!!  ')).toBe('hello-world');
    });

    it('drops accents and anything that is not a letter or a digit', () => {
      expect(slugify('Año nuevo ñandú.jpg')).toBe('ano-nuevo-nandu');
      expect(slugify('../../etc/passwd')).toBe('etc-passwd');
      expect(slugify('日本語.png')).toBe('');
      expect(slugify('')).toBe('');
    });

    it('is bounded and never ends with a dash', () => {
      const slug = slugify(`${'word '.repeat(40)}.png`);
      expect(slug.length).toBeLessThanOrEqual(48);
      expect(slug.endsWith('-')).toBe(false);
    });
  });

  it('round-trips a key through its public url', () => {
    const key = newImageKey();
    expect(imageUrlFor(key)).toBe(`/api/media/${key}`);
    expect(imageKeyFrom(imageUrlFor(key))).toBe(key);
  });

  it('only recognizes local image urls', () => {
    expect(imageKeyFrom('https://cdn.example.com/a.webp')).toBeNull();
    expect(imageKeyFrom('assets/public/img/banner.png')).toBeNull();
    expect(imageKeyFrom('/api/media/images/../../.env')).toBeNull();
    expect(imageKeyFrom('/api/media/images/2026/03/not-a-uuid.webp')).toBeNull();
    expect(imageKeyFrom('')).toBeNull();
    expect(imageKeyFrom(null)).toBeNull();
  });
});
