import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, uniqueName } from './support/test-app.js';

describe('Store settings', () => {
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

  it('is closed to anonymous visitors and to customers', async () => {
    await ctx.http().get('/api/admin/settings').expect(401);
    await ctx.http().put('/api/admin/settings').send({ orderNotificationEmail: null }).expect(401);

    const username = uniqueName('shopper');
    const { body } = await ctx.http().post('/api/auth/register').send({ username, password: 'secret-pass-1' });
    const customer = `Bearer ${body.accessToken}`;
    await ctx.http().get('/api/admin/settings').set('authorization', customer).expect(403);
    await ctx
      .http()
      .put('/api/admin/settings')
      .set('authorization', customer)
      .send({ orderNotificationEmail: 'x@example.com' })
      .expect(403);
  });

  it('saves the notification email, returns it, and clears it again', async () => {
    const saved = await asAdmin(ctx.http().put('/api/admin/settings'))
      .send({ orderNotificationEmail: ' owner@example.com ' })
      .expect(200);
    expect(saved.body).toEqual({ orderNotificationEmail: 'owner@example.com' });

    const read = await asAdmin(ctx.http().get('/api/admin/settings')).expect(200);
    expect(read.body).toEqual({ orderNotificationEmail: 'owner@example.com' });

    const cleared = await asAdmin(ctx.http().put('/api/admin/settings'))
      .send({ orderNotificationEmail: null })
      .expect(200);
    expect(cleared.body).toEqual({ orderNotificationEmail: null });

    await asAdmin(ctx.http().put('/api/admin/settings')).send({ orderNotificationEmail: 'owner@example.com' }).expect(200);
    const blank = await asAdmin(ctx.http().put('/api/admin/settings')).send({ orderNotificationEmail: '' }).expect(200);
    expect(blank.body).toEqual({ orderNotificationEmail: null });
  });

  it('keeps several emails separated by commas, tidied up', async () => {
    const saved = await asAdmin(ctx.http().put('/api/admin/settings'))
      .send({ orderNotificationEmail: ' owner@example.com ,partner@example.com;owner@example.com' })
      .expect(200);

    expect(saved.body).toEqual({ orderNotificationEmail: 'owner@example.com, partner@example.com' });
  });

  it('refuses a list with one address that is not an email, or with too many', async () => {
    for (const orderNotificationEmail of ['owner@example.com, nope', Array.from({ length: 11 }, (_, i) => `a${i}@example.com`).join(',')]) {
      await asAdmin(ctx.http().put('/api/admin/settings')).send({ orderNotificationEmail }).expect(400);
    }
  });

  it('refuses anything that is not an email', async () => {
    for (const orderNotificationEmail of ['not-an-email', 42, `${'a'.repeat(250)}@example.com`]) {
      await asAdmin(ctx.http().put('/api/admin/settings')).send({ orderNotificationEmail }).expect(400);
    }
    await asAdmin(ctx.http().put('/api/admin/settings')).send({}).expect(400);
    await asAdmin(ctx.http().put('/api/admin/settings')).send({ orderNotificationEmail: 'a@b.co', extra: 1 }).expect(400);
  });
});
