import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, uniqueName } from './support/test-app.js';

const NONE = { instagram: null, tiktok: null, facebook: null, pinterest: null };

describe('Footer social links', () => {
  let ctx: TestContext;
  let admin: string;

  const asAdmin = (req: import('supertest').Test) => req.set('authorization', `Bearer ${admin}`);
  const save = (body: object) => asAdmin(ctx.http().put('/api/admin/content/social')).send(body);

  beforeAll(async () => {
    ctx = await createTestApp();
    const login = await ctx.http().post('/api/auth/login').send({ username: 'admin', password: 'admin123' });
    admin = login.body.accessToken;
  });
  afterEach(async () => {
    await save(NONE).expect(200);
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('is public to read and starts with no network set', async () => {
    const { body } = await ctx.http().get('/api/content/social').expect(200);
    expect(body).toEqual(NONE);
  });

  it('can only be changed by an admin', async () => {
    await ctx.http().put('/api/admin/content/social').send(NONE).expect(401);

    const username = uniqueName('shopper');
    const { body } = await ctx.http().post('/api/auth/register').send({ username, password: 'secret-pass-1' });
    await ctx
      .http()
      .put('/api/admin/content/social')
      .set('authorization', `Bearer ${body.accessToken}`)
      .send(NONE)
      .expect(403);
  });

  it('saves the addresses, shows them publicly, and leaves out the ones that are blank', async () => {
    const saved = await save({
      instagram: '  https://instagram.com/baddies  ',
      tiktok: 'https://tiktok.com/@baddies',
      facebook: '',
      pinterest: null,
    }).expect(200);
    expect(saved.body).toEqual({
      instagram: 'https://instagram.com/baddies',
      tiktok: 'https://tiktok.com/@baddies',
      facebook: null,
      pinterest: null,
    });

    const published = await ctx.http().get('/api/content/social').expect(200);
    expect(published.body).toEqual(saved.body);

    // Blanking a network removes only that one.
    const cleared = await save({ ...saved.body, instagram: '' }).expect(200);
    expect(cleared.body).toEqual({ ...saved.body, instagram: null });
  });

  it('only accepts full web addresses', async () => {
    for (const bad of ['instagram.com/baddies', '@baddies', 'javascript:alert(1)', 'ftp://example.com/x', `https://example.com/${'a'.repeat(300)}`, 42]) {
      await save({ ...NONE, instagram: bad }).expect(400);
    }
    await save({ ...NONE, instagram: undefined }).expect(400);
    await save({ instagram: null, tiktok: null, facebook: null }).expect(400);
    await save({ ...NONE, twitter: 'https://x.com/baddies' }).expect(400);
  });
});
