import { describe, expect, it } from 'vitest';
import { imageKeyFrom, imageUrlFor, isImageKey, newImageKey } from './media.js';

describe('media keys', () => {
  it('generates unguessable keys of the expected shape, never from user input', () => {
    const key = newImageKey(new Date('2026-03-09T10:00:00Z'));

    expect(key).toMatch(/^images\/2026\/03\/[0-9a-f-]{36}\.webp$/);
    expect(isImageKey(key)).toBe(true);
    expect(newImageKey()).not.toBe(newImageKey());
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
