import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, uniqueName } from './support/test-app.js';

/**
 * Both routes allow only a few tries a minute, and every try counts, so each group of tests has an application of its
 * own (a fresh count) and an account of its own.
 */
const useAccount = () => {
  const account = { ctx: undefined as unknown as TestContext, username: '', email: '' };

  beforeAll(async () => {
    account.ctx = await createTestApp();
    account.ctx.mailer.reset();
    account.ctx.mailer.enabled = true;
    account.username = uniqueName('rp');
    account.email = `${account.username}@example.com`;
    await account.ctx
      .http()
      .post('/api/auth/register')
      .send({ username: account.username, password: 'old-pass-1234', email: account.email })
      .expect(201);
  });
  afterAll(async () => {
    account.ctx.mailer.reset();
    await account.ctx.app.close();
  });

  const ask = (login = account.email) => account.ctx.http().post('/api/auth/forgot-password').send({ login });
  const reset = (code: string, newPassword = 'brand-new-pass', login = account.email) =>
    account.ctx.http().post('/api/auth/reset-password').send({ login, code, newPassword });
  const login = (password: string) => account.ctx.http().post('/api/auth/login').send({ username: account.username, password });
  const lastCode = () => {
    const mail = account.ctx.mailer.sent[account.ctx.mailer.sent.length - 1];
    return /\n(\d{6})\n/.exec(mail.text)?.[1] ?? '';
  };

  return { ctx: () => account.ctx, username: () => account.username, email: () => account.email, ask, reset, login, lastCode };
};

describe('Password recovery: the whole way', () => {
  const account = useAccount();

  it('says whether the option is available, which depends on having an email provider', async () => {
    const on = await account.ctx().http().get('/api/auth/config').expect(200);
    expect(on.body.passwordReset).toBe(true);

    account.ctx().mailer.enabled = false;
    const off = await account.ctx().http().get('/api/auth/config').expect(200);
    expect(off.body.passwordReset).toBe(false);
    account.ctx().mailer.enabled = true;
  });

  it('sends a six digit code to the email of the account, without saying anything else', async () => {
    const response = await account.ask().expect(204);

    expect(response.text).toBe('');
    expect(account.ctx().mailer.sent).toHaveLength(1);
    expect(account.ctx().mailer.sent[0].to).toEqual([account.email()]);
    expect(account.ctx().mailer.sent[0].subject).toContain('password reset code');
    expect(account.lastCode()).toMatch(/^\d{6}$/);
  });

  it('sets the new password with that code: the old one stops working, the new one opens the account', async () => {
    await account.reset(account.lastCode()).expect(204);

    await account.login('old-pass-1234').expect(401);
    await account.login('brand-new-pass').expect(200);
  });

  it('uses a code once', async () => {
    await account.reset(account.lastCode(), 'yet-another-pass').expect(422);

    await account.login('brand-new-pass').expect(200);
  });
});

describe('Password recovery: asking for a code', () => {
  const account = useAccount();

  it('finds the account by username too', async () => {
    await account.ask(account.username()).expect(204);

    expect(account.ctx().mailer.sent).toHaveLength(1);
    expect(account.ctx().mailer.sent[0].to).toEqual([account.email()]);
  });

  it('does not send a second code within the minute', async () => {
    await account.ask().expect(204);

    expect(account.ctx().mailer.sent).toHaveLength(1);
  });

  it('answers the same, and sends nothing, for an account that does not exist', async () => {
    const before = account.ctx().mailer.sent.length;

    const known = await account.ask().expect(204);
    const unknown = await account.ask('nobody-here@example.com').expect(204);

    expect(unknown.text).toBe(known.text);
    expect(unknown.headers['content-length'] ?? '0').toBe(known.headers['content-length'] ?? '0');
    expect(account.ctx().mailer.sent).toHaveLength(before);
  });

  it('does not let a malformed request through', async () => {
    await account.ctx().http().post('/api/auth/forgot-password').send({ login: '' }).expect(400);
  });
});

describe('Password recovery: sending nothing without a provider', () => {
  const account = useAccount();

  it('sends no code, and still answers the same', async () => {
    account.ctx().mailer.enabled = false;

    await account.ask().expect(204);

    expect(account.ctx().mailer.sent).toHaveLength(0);
  });

  it('does not stop at a provider that fails', async () => {
    account.ctx().mailer.enabled = true;
    account.ctx().mailer.failure = new Error('provider down');

    await account.ask().expect(204);
  });
});

describe('Password recovery: the code', () => {
  const account = useAccount();
  let code: string;
  const wrongCode = () => (code === '000000' ? '000001' : '000000');

  it('refuses a wrong code with a generic answer, and changes nothing', async () => {
    await account.ask().expect(204);
    code = account.lastCode();

    const response = await account.reset(wrongCode()).expect(422);

    expect(response.body.code).toBe('invalid_reset_code');
    await account.login('old-pass-1234').expect(200);
  });

  it('refuses a code that is not six digits, and a new password that is too short', async () => {
    await account.reset('12345').expect(400);
    await account.reset('abcdef').expect(400);
    await account.reset(code, 'short').expect(400);
  });

  it('gives the same answer for an account that does not exist as for a wrong code', async () => {
    const unknown = await account.reset(code, 'brand-new-pass', 'nobody-here@example.com').expect(422);

    expect(unknown.body.code).toBe('invalid_reset_code');
  });
});

describe('Password recovery: too many wrong tries', () => {
  const account = useAccount();

  it('kills the code after five wrong ones, even for the right one', async () => {
    await account.ask().expect(204);
    const code = account.lastCode();
    const wrong = code === '000000' ? '000001' : '000000';

    for (let attempt = 0; attempt < 5; attempt++) {
      await account.reset(wrong).expect(422);
    }

    const response = await account.reset(code);
    expect([422, 429]).toContain(response.status);
    await account.login('old-pass-1234').expect(200);
  });
});
