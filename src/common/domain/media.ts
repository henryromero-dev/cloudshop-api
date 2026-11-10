import { randomUUID } from 'node:crypto';

export const API_PREFIX = 'api';

/**
 * Public URL prefix under which stored images are served. Entities keep the full path (`/api/media/images/...`),
 * so the front end can use it as-is when it shares the API origin (dev proxy / reverse proxy).
 */
export const MEDIA_URL_PREFIX = `/${API_PREFIX}/media/`;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const SLUG = '[a-z0-9]+(?:-[a-z0-9]+)*';
const IMAGE_KEY = new RegExp(String.raw`^images/\d{4}/\d{2}/${UUID}\.webp$`);
const LIBRARY_KEY = new RegExp(String.raw`^library/\d{4}/\d{2}/(?:(${SLUG})-)?${UUID}\.webp$`);
const MAX_SLUG_LENGTH = 48;

/** Whether the key is a stored picture: one of the shop (`images/…`) or one of the library (`library/…`). */
export const isImageKey = (key: string): boolean => IMAGE_KEY.test(key) || LIBRARY_KEY.test(key);

export const isLibraryKey = (key: string): boolean => LIBRARY_KEY.test(key);

export const imageUrlFor = (key: string): string => `${MEDIA_URL_PREFIX}${key}`;

/**
 * The storage key behind a locally stored image url, or `null` for anything else (external urls, front-end assets, empty values).
 */
export function imageKeyFrom(url: string | null | undefined): string | null {
  if (!url?.startsWith(MEDIA_URL_PREFIX)) {
    return null;
  }
  const key = url.slice(MEDIA_URL_PREFIX.length);
  return isImageKey(key) ? key : null;
}

/**
 * The part of a file name that is safe to keep in a key: lower case letters and digits joined by single dashes, no
 * accents, no extension, never empty slashes or dots. Empty when nothing usable is left.
 */
export function slugify(text: string): string {
  return text
    .replace(/\.[A-Za-z0-9]{1,8}$/, '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/, '');
}

/** The readable name kept in a library key (`summer-look` -> `summer look`), or `null` when it has none. */
export function libraryNameOf(key: string): string | null {
  const slug = LIBRARY_KEY.exec(key)?.[1];
  return slug ? slug.replaceAll('-', ' ') : null;
}

/** A new key for the library: the slug of the original name, then the unguessable part. */
export function newLibraryImageKey(originalName: string, now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const slug = slugify(originalName);
  return `library/${year}/${month}/${slug ? `${slug}-` : ''}${randomUUID()}.webp`;
}

/**
 * A new, unguessable key. The original filename is never used, which removes path and extension tricks entirely.
 */
export function newImageKey(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `images/${year}/${month}/${randomUUID()}.webp`;
}
