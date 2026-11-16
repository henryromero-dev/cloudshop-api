import { describe, expect, it } from 'vitest';
import { buildPasswordResetEmail } from './password-reset-email.js';

const build = (overrides: Partial<Parameters<typeof buildPasswordResetEmail>[0]> = {}) =>
  buildPasswordResetEmail({ code: '042917', minutes: 15, storeName: 'Baddies', ...overrides });

describe('buildPasswordResetEmail', () => {
  it('puts the code in the subject line of nothing but the store, and in the body', () => {
    const email = build();

    expect(email.subject).toBe('Baddies: your password reset code');
    expect(email.subject).not.toContain('042917');
    expect(email.text).toContain('042917');
    expect(email.html).toContain('042917');
  });

  it('says how long it works, and what to do if it was not asked for', () => {
    const email = build({ minutes: 15 });

    expect(email.text).toContain('15 minutes');
    expect(email.text).toContain('If you did not ask for it');
    expect(email.html).toContain('If you did not ask for it');
  });

  it('keeps the leading zeros of the code', () => {
    expect(build({ code: '000123' }).text).toContain('000123');
  });

  it('escapes what it puts in HTML', () => {
    const email = build({ storeName: '<b>Shop</b>' , code: '<i>1</i>' });

    expect(email.html).not.toContain('<i>1</i>');
    expect(email.html).toContain('&lt;i&gt;1&lt;/i&gt;');
  });
});
