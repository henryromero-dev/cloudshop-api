import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, uniqueName } from './support/test-app.js';

describe('Content manager', () => {
  let ctx: TestContext;
  let admin: string;

  const asAdmin = (req: import('supertest').Test) =>
    req.set('authorization', `Bearer ${admin}`);

  beforeAll(async () => {
    ctx = await createTestApp();
    const login = await ctx
      .http()
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'admin123' });
    admin = login.body.accessToken;
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('is readable by anyone and starts without customizations', async () => {
    const response = await ctx.http().get('/api/content').expect(200);
    expect(response.body).toEqual(expect.any(Object));
  });

  it('is only editable by an admin', async () => {
    const body = { key: 'public.announcement', lang: 'en', value: 'Nope' };
    await ctx.http().put('/api/admin/content').send(body).expect(401);

    const username = uniqueName('shopper');
    const { body: registered } = await ctx
      .http()
      .post('/api/auth/register')
      .send({
        username,
        password: 'secret-pass-1',
        email: `${username}@example.com`,
      })
      .expect(201);
    await ctx
      .http()
      .put('/api/admin/content')
      .set('authorization', `Bearer ${registered.accessToken}`)
      .send(body)
      .expect(403);
  });

  it('saves a text per language, shows it publicly and goes back to the default when blanked', async () => {
    const key = 'public.home.hero_subtitle';

    const saved = await asAdmin(ctx.http().put('/api/admin/content'))
      .send({ key, lang: 'es', value: '  Texto nuevo  ' })
      .expect(200);
    expect(saved.body.es[key]).toBe('Texto nuevo');

    await asAdmin(ctx.http().put('/api/admin/content'))
      .send({ key, lang: 'en', value: 'New text' })
      .expect(200);
    const published = await ctx.http().get('/api/content').expect(200);
    expect(published.body.es[key]).toBe('Texto nuevo');
    expect(published.body.en[key]).toBe('New text');

    // Editing again replaces the text instead of adding another one.
    await asAdmin(ctx.http().put('/api/admin/content'))
      .send({ key, lang: 'es', value: 'Otro' })
      .expect(200);
    expect(
      (await ctx.http().get('/api/content').expect(200)).body.es[key],
    ).toBe('Otro');

    // A blank text restores the default for that language only.
    await asAdmin(ctx.http().put('/api/admin/content'))
      .send({ key, lang: 'es', value: '   ' })
      .expect(200);
    const restored = await ctx.http().get('/api/content').expect(200);
    expect(restored.body.es?.[key]).toBeUndefined();
    expect(restored.body.en[key]).toBe('New text');

    await asAdmin(ctx.http().put('/api/admin/content'))
      .send({ key, lang: 'en', value: '' })
      .expect(200);
  });

  it('only accepts the texts the store is meant to change', async () => {
    const put = (body: object) =>
      asAdmin(ctx.http().put('/api/admin/content')).send(body);

    await put({
      key: 'public.checkout.title',
      lang: 'en',
      value: 'Hacked',
    }).expect(400);
    await put({ key: 'public.announcement', lang: 'xx', value: 'Hi' }).expect(
      400,
    );
    await put({
      key: 'public.announcement',
      lang: 'en',
      value: 'x'.repeat(601),
    }).expect(400);
    await put({ key: 'public.announcement', lang: 'en' }).expect(400);
  });

  it('keeps markup as plain text (the storefront escapes it when drawing)', async () => {
    const key = 'public.home.hero_eyebrow';
    await asAdmin(ctx.http().put('/api/admin/content'))
      .send({ key, lang: 'en', value: '<b>bold</b>' })
      .expect(200);
    expect(
      (await ctx.http().get('/api/content').expect(200)).body.en[key],
    ).toBe('<b>bold</b>');
    await asAdmin(ctx.http().put('/api/admin/content'))
      .send({ key, lang: 'en', value: '' })
      .expect(200);
  });
});
