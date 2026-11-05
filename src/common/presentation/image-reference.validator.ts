import { ValidationOptions, registerDecorator } from 'class-validator';
import { imageKeyFrom } from '../domain/media.js';

const EXTERNAL_URL = /^https?:\/\/\S{1,480}$/;
const FRONT_END_ASSET = /^assets\/[A-Za-z0-9_./-]{1,200}$/;

/**
 * What an `image` field may hold: nothing, an image uploaded through this API (`/api/media/images/...`),
 * an http(s) url, or a static asset path of the front end. Data URIs and anything else are rejected,
 * so pictures always go through the upload endpoint and end up on the server's disk.
 */
export const isImageReference = (value: unknown): boolean =>
  value === '' ||
  (typeof value === 'string' &&
    (imageKeyFrom(value) !== null ||
      EXTERNAL_URL.test(value) ||
      (FRONT_END_ASSET.test(value) && !value.includes('..'))));

export function IsImageReference(options?: ValidationOptions): PropertyDecorator {
  return (target, propertyName) => {
    registerDecorator({
      name: 'isImageReference',
      target: target.constructor,
      propertyName: String(propertyName),
      options: {
        message: `${String(propertyName)} must be an image uploaded through the API, an http(s) url or an assets/ path`,
        ...options,
      },
      validator: { validate: isImageReference },
    });
  };
}
