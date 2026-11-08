import {
  ValidationArguments,
  ValidationOptions,
  registerDecorator,
} from 'class-validator';
import { VENEZUELA, isVenezuelanState } from '../domain/venezuela.js';

/**
 * A state must be one of Venezuela's when the address is in Venezuela. For any other country the state is free text
 * (the store only ships to Venezuela, but old orders and API clients may carry other countries).
 */
export const isStateOfCountry = (state: unknown, country: unknown): boolean =>
  country === VENEZUELA ? isVenezuelanState(state) : true;

export function IsStateOfCountry(
  options?: ValidationOptions,
): PropertyDecorator {
  return (target, propertyName) => {
    registerDecorator({
      name: 'isStateOfCountry',
      target: target.constructor,
      propertyName: String(propertyName),
      options: {
        message: `${String(propertyName)} must be one of the states of Venezuela`,
        ...options,
      },
      validator: {
        validate: (value: unknown, args?: ValidationArguments) =>
          isStateOfCountry(value, (args?.object as { country?: unknown })?.country),
      },
    });
  };
}
