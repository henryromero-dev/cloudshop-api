import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, uniqueName } from './support/test-app.js';

/**
 * The route allows only a few tries a minute (it is where a stolen session would guess the current password), and
 * every try counts, so each group of tests has an application of its own, with a fresh count.
 */
const useAccount = () => {
  const account = { ctx: undefined as unknown as TestContext, username: '', token: '' };

  beforeAll(async () => {
    account.ctx = await createTestApp();
    account.username = uniqueName('pw');
    const { body } = await account.ctx
      .http()
      .post('/api/auth/register')
      .send({ username: account.username, password: 'secret-pass-1', email: `${account.username}@example.com` })
      .expect(201);
    account.token = body.accessToken;
  });
  afterAll(async () => {
    await account.ctx.app.close();
  });

  return {
    ctx: () => account.ctx,
    username: () => account.username,
    token: () => account.token,
    change: (body: object, bearer: string | null = account.token) => {
      const request = account.ctx.http().post('/api/auth/change-password');
      if (bearer) request.set('authorization', `Bearer ${bearer}`);
      return request.send(body);
    },
    login: (password: string) => account.ctx.http().post('/api/auth/login').send({ username: account.username, password }),
  };
};

describe('Change password: what is refused', () => {
  const account = useAccount();

  it('asks for a session', async () => {
    await account.change({ currentPassword: 'secret-pass-1', newPassword: 'brand-new-pass' }, null).expect(401);
  });

  it('refuses a wrong current password with a business error, which does not end the session', async () => {
    const response = await account.change({ currentPassword: 'not-the-one', newPassword: 'brand-new-pass' }).expect(422);

    expect(response.body.code).toBe('current_password_incorrect');
    await account.ctx().http().get('/api/auth/me').set('authorization', `Bearer ${account.token()}`).expect(200);
  });

  it('refuses a new password that is the same as the current one', async () => {
    const response = await account.change({ currentPassword: 'secret-pass-1', newPassword: 'secret-pass-1' }).expect(422);

    expect(response.body.code).toBe('password_unchanged');
  });

  it('refuses a new password that is too short or too long', async () => {
    await account.change({ currentPassword: 'secret-pass-1', newPassword: 'short' }).expect(400);
    await account.change({ currentPassword: 'secret-pass-1', newPassword: 'x'.repeat(73) }).expect(400);
  });
});

describe('Change password: malformed bodies', () => {
  const account = useAccount();

  it('refuses a missing or empty current password, a missing new one, and anything extra', async () => {
    await account.change({ newPassword: 'brand-new-pass' }).expect(400);
    await account.change({ currentPassword: '', newPassword: 'brand-new-pass' }).expect(400);
    await account.change({ currentPassword: 'secret-pass-1' }).expect(400);
    await account.change({ currentPassword: 'secret-pass-1', newPassword: 'brand-new-pass', extra: 1 }).expect(400);
  });
});

describe('Change password: changing it', () => {
  const account = useAccount();

  it('changes it: the old one stops working, the new one opens the account, and the session goes on', async () => {
    await account.change({ currentPassword: 'secret-pass-1', newPassword: 'brand-new-pass' }).expect(204);

    await account.login('secret-pass-1').expect(401);
    await account.login('brand-new-pass').expect(200);
    await account.ctx().http().get('/api/auth/me').set('authorization', `Bearer ${account.token()}`).expect(200);
  });

  it('can be done again, from the new password', async () => {
    await account.change({ currentPassword: 'brand-new-pass', newPassword: 'another-new-pass' }).expect(204);

    await account.login('another-new-pass').expect(200);
  });
});

describe('Change password: guessing', () => {
  const account = useAccount();

  it('limits how many guesses of the current password can be made in a minute', async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 8; attempt++) {
      statuses.push((await account.change({ currentPassword: `wrong-${attempt}`, newPassword: 'whatever-pass' })).status);
    }

    expect(statuses.slice(0, 5)).toEqual([422, 422, 422, 422, 422]);
    expect(statuses.slice(5)).toEqual([429, 429, 429]);
  });
});
