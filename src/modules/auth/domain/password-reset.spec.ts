import { describe, expect, it } from 'vitest';
import { hashResetCode, newResetCode, resetCodeMatches } from './password-reset.js';

describe('newResetCode', () => {
  it('is six digits, zeros included', () => {
    for (let i = 0; i < 200; i++) {
      expect(newResetCode()).toMatch(/^\d{6}$/);
    }
  });

  it('is not always the same', () => {
    expect(new Set(Array.from({ length: 30 }, () => newResetCode())).size).toBeGreaterThan(20);
  });
});

describe('hashResetCode', () => {
  it('is the same for the same code and key, and a hex digest that fits the column', () => {
    expect(hashResetCode('123456', 'secret')).toBe(hashResetCode('123456', 'secret'));
    expect(hashResetCode('123456', 'secret')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('depends on the code and on the key, so the table alone does not give the codes away', () => {
    expect(hashResetCode('123456', 'secret')).not.toBe(hashResetCode('123457', 'secret'));
    expect(hashResetCode('123456', 'secret')).not.toBe(hashResetCode('123456', 'other'));
    expect(hashResetCode('123456', 'secret')).not.toContain('123456');
  });
});

describe('resetCodeMatches', () => {
  const stored = hashResetCode('123456', 'secret');

  it('accepts the code that was sent', () => {
    expect(resetCodeMatches('123456', stored, 'secret')).toBe(true);
  });

  it.each(['123457', '', '12345', '1234567', 'abcdef'])('refuses %j', (code) => {
    expect(resetCodeMatches(code, stored, 'secret')).toBe(false);
  });

  it('refuses a stored value that is not a hash of the right size, without failing', () => {
    expect(resetCodeMatches('123456', 'short', 'secret')).toBe(false);
  });
});
