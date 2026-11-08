import { describe, expect, it } from 'vitest';
import { VENEZUELA_STATES } from '../domain/venezuela.js';
import { isStateOfCountry } from './state-of-country.validator.js';

describe('isStateOfCountry', () => {
  it('lists the 24 federal entities of Venezuela, without repeats', () => {
    expect(VENEZUELA_STATES).toHaveLength(24);
    expect(new Set(VENEZUELA_STATES).size).toBe(24);
    expect(VENEZUELA_STATES).toContain('Distrito Capital');
  });

  it('accepts every Venezuelan state for a Venezuelan address', () => {
    for (const state of VENEZUELA_STATES) {
      expect(isStateOfCountry(state, 'VE')).toBe(true);
    }
  });

  it('refuses anything else for a Venezuelan address, including a wrong case or a stray space', () => {
    for (const state of ['Texas', 'miranda', 'Miranda ', '', 'Vargas', 42, null, undefined]) {
      expect(isStateOfCountry(state, 'VE')).toBe(false);
    }
  });

  it('does not restrict the state of another country', () => {
    expect(isStateOfCountry('Texas', 'US')).toBe(true);
  });
});
