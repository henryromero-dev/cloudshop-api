import { randomUUID } from 'node:crypto';

export const API_PREFIX = 'api';

/**
 * Public URL prefix under which stored images are served. Entities keep the full path (`/api/media/images/...`),
 * so the front end can use it as-is when it shares the API origin (dev proxy / reverse proxy).
 */
export const MEDIA_URL_PREFIX = `/${API_PREFIX}/media/`;

const IMAGE_KEY = /^images\/\d{4}\/\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

export const isImageKey = (key: string): boolean => IMAGE_KEY.test(key);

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
 * A new, unguessable key. The original filename is never used, which removes path and extension tricks entirely.
 */
export function newImageKey(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `images/${year}/${month}/${randomUUID()}.webp`;
}
