import { describe, expect, it } from 'vitest';
import { newImageKey, imageUrlFor } from '../domain/media.js';
import { isImageReference } from './image-reference.validator.js';

describe('isImageReference', () => {
  it.each([
    ['', true],
    [imageUrlFor(newImageKey()), true],
    ['https://cdn.example.com/a.webp', true],
    ['http://localhost:3000/a.png', true],
    ['assets/public/img/banner.png', true],
    ['data:image/png;base64,iVBORw0KGgo=', false],
    ['javascript:alert(1)', false],
    ['/etc/passwd', false],
    ['assets/../secret', false],
    ['/api/media/images/not-a-valid-key.webp', false],
    ['ftp://host/file.png', false],
    [42, false],
    [null, false],
  ])('%j -> %s', (value, expected) => {
    expect(isImageReference(value)).toBe(expected);
  });
});
