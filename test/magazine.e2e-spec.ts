import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, uniqueName } from './support/test-app.js';

const frame = { x: 10, y: 10, w: 40, h: 20, rotation: 0, opacity: 1, locked: false, hidden: false };
const textElement = (id: string, html: string) => ({
  ...frame,
  id,
  type: 'text',
  html,
  fontFamily: 'Georgia',
  fontSize: 4,
  color: '#111111',
  align: 'left',
  lineHeight: 1.2,
  letterSpacing: 0,
});
const document = (elements: unknown[]) => ({
  version: 1,
  ratio: 0.75,
  background: { type: 'color', color: '#f5f5f5' },
  elements,
});

describe('Magazine', () => {
  let ctx: TestContext;
  let admin: string;

  const asAdmin = (req: import('supertest').Test) => req.set('authorization', `Bearer ${admin}`);

  beforeAll(async () => {
    ctx = await createTestApp();
    const login = await ctx.http().post('/api/auth/login').send({ username: 'admin', password: 'admin123' });
    admin = login.body.accessToken;
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('is only editable by an admin', async () => {
    await ctx.http().get('/api/admin/magazine/pages').expect(401);
    await ctx.http().post('/api/admin/magazine/pages').send({ title: 'Nope' }).expect(401);

    const username = uniqueName('shopper');
    const { body: registered } = await ctx
      .http()
      .post('/api/auth/register')
      .send({ username, password: 'secret-pass-1', email: `${username}@example.com` })
      .expect(201);
    await ctx
      .http()
      .post('/api/admin/magazine/pages')
      .set('authorization', `Bearer ${registered.accessToken}`)
      .send({ title: 'Nope' })
      .expect(403);
  });

  it('shows visitors only the published pages, in order', async () => {
    const title = uniqueName('page');
    const { body: page } = await asAdmin(ctx.http().post('/api/admin/magazine/pages')).send({ title }).expect(201);
    expect(page.published).toBe(false);

    const hidden = await ctx.http().get('/api/magazine').expect(200);
    expect(hidden.body.pages.map((published: { id: string }) => published.id)).not.toContain(page.id);

    await asAdmin(ctx.http().put(`/api/admin/magazine/pages/${page.id}`)).send({ published: true }).expect(200);
    const shown = await ctx.http().get('/api/magazine').expect(200);
    const found = shown.body.pages.find((published: { id: string }) => published.id === page.id);
    expect(found).toMatchObject({ title, doc: { version: 1 } });
  });

  it('saves the canvas with its stacking order and cleans the rich text', async () => {
    const { body: page } = await asAdmin(ctx.http().post('/api/admin/magazine/pages'))
      .send({ title: uniqueName('canvas') })
      .expect(201);

    const doc = document([textElement('back', '<p>one</p>'), textElement('front', '<p onclick="x()">two<script>alert(1)</script></p>')]);
    const saved = await asAdmin(ctx.http().put(`/api/admin/magazine/pages/${page.id}`)).send({ doc }).expect(200);

    expect(saved.body.doc.elements.map((element: { id: string }) => element.id)).toEqual(['back', 'front']);
    expect(saved.body.doc.elements[1].html).toBe('<p>two</p>');
    expect(saved.body.doc.background).toEqual({ type: 'color', color: '#f5f5f5' });

    const read = await asAdmin(ctx.http().get(`/api/admin/magazine/pages/${page.id}`)).expect(200);
    expect(read.body.doc.elements).toHaveLength(2);
  });

  it('refuses a canvas that breaks the contract', async () => {
    const { body: page } = await asAdmin(ctx.http().post('/api/admin/magazine/pages'))
      .send({ title: uniqueName('invalid') })
      .expect(201);
    const url = `/api/admin/magazine/pages/${page.id}`;

    const outsideImage = document([
      { ...frame, id: 'a', type: 'image', url: 'https://evil.example/x.png', alt: '', fit: 'cover', radius: 0 },
    ]);
    const response = await asAdmin(ctx.http().put(url)).send({ doc: outsideImage }).expect(422);
    expect(response.body.code).toBe('invalid_page_document');

    await asAdmin(ctx.http().put(url)).send({ doc: document([textElement('same', ''), textElement('same', '')]) }).expect(422);
    await asAdmin(ctx.http().put(url)).send({ doc: { ...document([]), background: { type: 'color', color: 'red' } } }).expect(422);
  });

  it('lists the newest page first, for the back office and for visitors', async () => {
    const created: string[] = [];
    for (const label of ['first', 'second', 'third']) {
      const { body } = await asAdmin(ctx.http().post('/api/admin/magazine/pages')).send({ title: uniqueName(label) }).expect(201);
      await asAdmin(ctx.http().put(`/api/admin/magazine/pages/${body.id}`)).send({ published: true }).expect(200);
      created.push(body.id);
    }
    const expected = [...created].reverse();

    const admin = await asAdmin(ctx.http().get('/api/admin/magazine/pages')).expect(200);
    expect(admin.body.every((page: { doc?: unknown }) => page.doc !== undefined)).toBe(true);
    const adminIds: string[] = admin.body.map((page: { id: string }) => page.id);
    expect(adminIds.filter((id) => created.includes(id))).toEqual(expected);

    const visitors = await ctx.http().get('/api/magazine').expect(200);
    const publicIds: string[] = visitors.body.pages.map((page: { id: string }) => page.id);
    expect(publicIds.filter((id) => created.includes(id))).toEqual(expected);
  });

  it('deletes a page', async () => {
    const { body: page } = await asAdmin(ctx.http().post('/api/admin/magazine/pages')).send({ title: uniqueName('gone') }).expect(201);
    await asAdmin(ctx.http().delete(`/api/admin/magazine/pages/${page.id}`)).expect(204);
    await asAdmin(ctx.http().get(`/api/admin/magazine/pages/${page.id}`)).expect(404);
  });
});
