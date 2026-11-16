import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, uniqueName } from './support/test-app.js';

describe('Auth', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('registers a customer and returns a session', async () => {
    const username = uniqueName('maria');
    const { body, status } = await ctx
      .http()
      .post('/api/auth/register')
      .send({ username, password: 'secret-pass-1', email: `${username}@example.com` });

    expect(status).toBe(201);
    expect(body.accessToken).toEqual(expect.any(String));
    expect(body.user).toMatchObject({ username, role: 'customer', email: `${username}@example.com` });
    expect(body.user.passwordHash).toBeUndefined();
  });

  describe('sign-up bot check', () => {
    afterEach(() => ctx.captcha.disable());

    it('advertises no site key while the check is off', async () => {
      const { body } = await ctx.http().get('/api/auth/config').expect(200);
      expect(body).toEqual({ captchaSiteKey: null, textCaptcha: false, passwordReset: false });
    });

    it('advertises the site key once the check is on', async () => {
      ctx.captcha.enable();
      const { body } = await ctx.http().get('/api/auth/config').expect(200);
      expect(body).toEqual({ captchaSiteKey: 'test-site-key', textCaptcha: false, passwordReset: false });
    });

    it('registers with a genuine token and rejects a missing or fake one with 422', async () => {
      ctx.captcha.enable();
      const username = uniqueName('human');

      const missing = await ctx.http().post('/api/auth/register').send({ username, password: 'secret-pass-1' }).expect(422);
      expect(missing.body.code).toBe('captcha_failed');
      await ctx.http().post('/api/auth/register').send({ username, password: 'secret-pass-1', captchaToken: 'forged' }).expect(422);

      await ctx.http().post('/api/auth/register').send({ username, password: 'secret-pass-1', captchaToken: 'valid-token' }).expect(201);
    });

    it('does not require a token for login', async () => {
      ctx.captcha.enable();
      await ctx.http().post('/api/auth/login').send({ username: 'admin', password: 'admin123' }).expect(200);
    });
  });

  describe('sign-up character check', () => {
    afterEach(() => {
      ctx.textCaptcha.enabled = false;
    });

    it('is advertised in the config only while on', async () => {
      ctx.textCaptcha.enabled = true;
      const { body } = await ctx.http().get('/api/auth/config').expect(200);
      expect(body.textCaptcha).toBe(true);
    });

    it('issues a picture and id on demand, without logging in', async () => {
      const { body } = await ctx.http().get('/api/auth/captcha').expect(200);
      expect(body).toEqual({ id: expect.any(String), image: expect.stringMatching(/^data:image\/svg\+xml;base64,/) });
    });

    // One sign-up only: /auth/register allows 10 a minute per address and this file is already close to it.
    // Wrong, missing, reused and expired answers are covered by the service and generator unit tests.
    it('registers with the characters read from a freshly issued picture', async () => {
      ctx.textCaptcha.enabled = true;
      const { id } = (await ctx.http().get('/api/auth/captcha')).body;
      await ctx
        .http()
        .post('/api/auth/register')
        .send({ username: uniqueName('typed'), password: 'secret-pass-1', textCaptchaId: id, textCaptchaAnswer: 'abc12' })
        .expect(201);
    });
  });

  it('rejects duplicate usernames case-insensitively and weak passwords', async () => {
    const username = uniqueName('dup');
    await ctx.http().post('/api/auth/register').send({ username, password: 'secret-pass-1' }).expect(201);

    const duplicate = await ctx
      .http()
      .post('/api/auth/register')
      .send({ username: username.toUpperCase(), password: 'secret-pass-1' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.code).toBe('username_taken');

    await ctx.http().post('/api/auth/register').send({ username: uniqueName('weak'), password: '123' }).expect(400);
  });

  it('logs in by username or email and exposes the current user', async () => {
    const username = uniqueName('lena');
    const email = `${username}@example.com`;
    await ctx.http().post('/api/auth/register').send({ username, email, password: 'secret-pass-1' }).expect(201);

    for (const login of [username, email.toUpperCase()]) {
      const { body } = await ctx.http().post('/api/auth/login').send({ username: login, password: 'secret-pass-1' }).expect(200);
      const me = await ctx.http().get('/api/auth/me').set('authorization', `Bearer ${body.accessToken}`).expect(200);
      expect(me.body.username).toBe(username);
    }
  });

  it('does not reveal whether the user or the password was wrong', async () => {
    const unknown = await ctx.http().post('/api/auth/login').send({ username: 'nobody-here', password: 'whatever1' });
    const wrong = await ctx.http().post('/api/auth/login').send({ username: 'admin', password: 'wrong-password' });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it('protects private routes and enforces roles', async () => {
    await ctx.http().get('/api/auth/me').expect(401);
    await ctx.http().get('/api/auth/me').set('authorization', 'Bearer not-a-token').expect(401);
    await ctx.http().get('/api/admin/dashboard').expect(401);

    const username = uniqueName('plain');
    const { body } = await ctx.http().post('/api/auth/register').send({ username, password: 'secret-pass-1' });
    await ctx.http().get('/api/admin/dashboard').set('authorization', `Bearer ${body.accessToken}`).expect(403);

    const admin = await ctx.http().post('/api/auth/login').send({ username: 'admin', password: 'admin123' }).expect(200);
    expect(admin.body.user.role).toBe('admin');
    const stats = await ctx.http().get('/api/admin/dashboard').set('authorization', `Bearer ${admin.body.accessToken}`).expect(200);
    expect(stats.body.products).toBeGreaterThan(0);
  });

  it('reports health', async () => {
    const { body } = await ctx.http().get('/api/health').expect(200);
    expect(body).toEqual({ status: 'ok', database: 'up' });
  });
});
