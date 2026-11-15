import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, uniqueName } from './support/test-app.js';

const NONE = { email: null, phone: null };

describe('Footer contact details', () => {
  let ctx: TestContext;
  let admin: string;

  const asAdmin = (req: import('supertest').Test) => req.set('authorization', `Bearer ${admin}`);
  const save = (body: object) => asAdmin(ctx.http().put('/api/admin/content/contact')).send(body);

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

  it('is public to read and starts with nothing set', async () => {
    const { body } = await ctx.http().get('/api/content/contact').expect(200);
    expect(body).toEqual(NONE);
  });

  it('can only be changed by an admin', async () => {
    await ctx.http().put('/api/admin/content/contact').send(NONE).expect(401);

    const username = uniqueName('shopper');
    const { body } = await ctx.http().post('/api/auth/register').send({ username, password: 'secret-pass-1' });
    await ctx
      .http()
      .put('/api/admin/content/contact')
      .set('authorization', `Bearer ${body.accessToken}`)
      .send(NONE)
      .expect(403);
  });

  it('saves the details, shows them publicly, and clears the blank ones', async () => {
    const saved = await save({ email: '  hola@baddies.com  ', phone: '+58 412-555-0000' }).expect(200);
    expect(saved.body).toEqual({ email: 'hola@baddies.com', phone: '+58 412-555-0000' });

    const published = await ctx.http().get('/api/content/contact').expect(200);
    expect(published.body).toEqual(saved.body);

    const cleared = await save({ ...saved.body, phone: '' }).expect(200);
    expect(cleared.body).toEqual({ email: 'hola@baddies.com', phone: null });
  });

  it('refuses an invalid email or phone', async () => {
    for (const bad of ['nope', 'a@b', 42]) {
      await save({ ...NONE, email: bad }).expect(400);
    }
    for (const bad of ['abc', '12', 'javascript:1', `+${'1'.repeat(30)}`, 42]) {
      await save({ ...NONE, phone: bad }).expect(400);
    }
    await save({ email: null }).expect(400);
  });
});
