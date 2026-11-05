import { ValidationOptions, registerDecorator } from 'class-validator';

/**
 * Limits a string by its size in bytes (UTF-8), not by characters.
 * bcrypt silently ignores everything past 72 bytes, which a character limit does not protect against.
 */
export function MaxBytes(max: number, options?: ValidationOptions) {
  return (target: object, propertyName: string): void => {
    registerDecorator({
      name: 'maxBytes',
      target: target.constructor,
      propertyName,
      options: { message: `${propertyName} must be at most ${max} bytes long`, ...options },
      validator: {
        validate: (value: unknown) => typeof value === 'string' && Buffer.byteLength(value, 'utf8') <= max,
      },
    });
  };
}
