import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { imageKeyFrom } from '../src/common/domain/media.js';
import { TestContext, createTestApp, shipping, uniqueName } from './support/test-app.js';

const png = (width = 64, height = 64) =>
  sharp({ create: { width, height, channels: 3, background: '#e6177e' } }).png().toBuffer();

describe('Media (images on the server disk)', () => {
  let ctx: TestContext;
  let admin: string;
  let customer: string;
  let storageRoot: string;

  const asAdmin = (req: import('supertest').Test) => req.set('authorization', `Bearer ${admin}`);

  const upload = (data: Buffer, filename = 'photo.png', token = admin) =>
    ctx.http().post('/api/admin/media/images').set('authorization', `Bearer ${token}`).attach('file', data, filename);

  const uploadImage = async (): Promise<string> => {
    const { body } = await upload(await png()).expect(201);
    return body.url as string;
  };

  const fileOf = (url: string) => resolve(storageRoot, imageKeyFrom(url) ?? 'missing');

  beforeAll(async () => {
    ctx = await createTestApp();
    storageRoot = resolve(process.cwd(), ctx.app.get(ConfigService).get<string>('STORAGE_DIR') as string);
    admin = (await ctx.http().post('/api/auth/login').send({ username: 'admin', password: 'admin123' })).body.accessToken;
    const username = uniqueName('shopper');
    customer = (await ctx.http().post('/api/auth/register').send({ username, password: 'secret-pass-1' })).body.accessToken;
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  describe('upload', () => {
    it('is reserved to admins', async () => {
      const data = await png();
      await ctx.http().post('/api/admin/media/images').attach('file', data, 'a.png').expect(401);
      await upload(data, 'a.png', customer).expect(403);
    });

    it('writes a normalized WebP to the disk and serves it back', async () => {
      const { body } = await upload(await png(3000, 2000), 'holiday photo.PNG').expect(201);

      expect(body.url).toMatch(/^\/api\/media\/images\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.webp$/);
      expect(body.url).not.toContain('holiday');
      expect(existsSync(fileOf(body.url))).toBe(true);

      const served = await ctx.http().get(body.url).buffer(true).parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      });
      expect(served.status).toBe(200);
      expect(served.headers['content-type']).toBe('image/webp');
      expect(served.headers['cache-control']).toContain('immutable');
      expect(served.headers['cross-origin-resource-policy']).toBe('cross-origin');

      const data = served.body as Buffer;
      expect(data.subarray(0, 4).toString()).toBe('RIFF');
      expect(data.subarray(8, 12).toString()).toBe('WEBP');
      const { width, height } = await sharp(data).metadata();
      expect(Math.max(width ?? 0, height ?? 0)).toBe(1600);
    });

    it('rejects what is not a real raster image, whatever the file name says', async () => {
      const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>');
      for (const [data, name] of [
        [Buffer.from('just some text'), 'notes.png'],
        [svg, 'logo.png'],
        [Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from('truncated')]), 'broken.png'],
      ] as const) {
        const response = await upload(data, name);
        expect(response.status).toBe(415);
        expect(response.body.code).toBe('invalid_image');
      }
    });

    it('rejects a request without a file and an oversized file', async () => {
      const empty = await ctx.http().post('/api/admin/media/images').set('authorization', `Bearer ${admin}`);
      expect(empty.status).toBe(422);
      expect(empty.body.code).toBe('file_required');

      const tooBig = await upload(Buffer.alloc(1.5 * 1024 * 1024, 1));
      expect(tooBig.status).toBe(413);
    });

    it('cannot be tricked into serving files outside the storage folder', async () => {
      await ctx.http().get('/api/media/images/..%2F..%2F.env/x.webp').expect(404);
      await ctx.http().get('/api/media/images/2026/01/..%2F..%2F..%2Fpackage.json').expect(404);
      await ctx.http().get('/api/media/images/2026/01/00000000-0000-4000-8000-000000000000.webp').expect(404);
    });
  });

  describe('image fields', () => {
    it('only accept uploaded images, http(s) urls and front-end assets', async () => {
      const code = () => uniqueName('IMG').toUpperCase().slice(0, 20);
      const create = (image: string) => asAdmin(ctx.http().post('/api/admin/categories')).send({ name: 'Img test', code: code(), image });

      expect((await create('data:image/png;base64,iVBORw0KGgo=')).status).toBe(400);
      expect((await create('/etc/passwd')).status).toBe(400);
      expect((await create('assets/../secret')).status).toBe(400);
      expect((await create('/api/media/images/not-a-valid-key.webp')).status).toBe(400);

      expect((await create('')).status).toBe(201);
      expect((await create('https://cdn.example.com/a.webp')).status).toBe(201);
      expect((await create('assets/public/img/banner.png')).status).toBe(201);
      expect((await create(await uploadImage())).status).toBe(201);
    });
  });

  describe('lifecycle on the disk', () => {
    it('removes a category picture when it is replaced or the category is deleted', async () => {
      const first = await uploadImage();
      const second = await uploadImage();
      const code = uniqueName('CAT').toUpperCase().slice(0, 20);

      const { body } = await asAdmin(ctx.http().post('/api/admin/categories')).send({ name: 'Pics', code, image: first }).expect(201);
      expect(existsSync(fileOf(first))).toBe(true);

      await asAdmin(ctx.http().put(`/api/admin/categories/${body.id}`)).send({ name: 'Pics', code, image: second }).expect(200);
      expect(existsSync(fileOf(first))).toBe(false);
      expect(existsSync(fileOf(second))).toBe(true);

      await asAdmin(ctx.http().delete(`/api/admin/categories/${body.id}`)).expect(204);
      expect(existsSync(fileOf(second))).toBe(false);
    });

    it('keeps a picture while any record still uses it', async () => {
      const shared = await uploadImage();
      const make = (name: string) =>
        asAdmin(ctx.http().post('/api/admin/categories')).send({ name, code: uniqueName('SH').toUpperCase().slice(0, 20), image: shared }).expect(201);
      const one = (await make('One')).body;
      const two = (await make('Two')).body;

      await asAdmin(ctx.http().delete(`/api/admin/categories/${one.id}`)).expect(204);
      expect(existsSync(fileOf(shared))).toBe(true);

      await asAdmin(ctx.http().delete(`/api/admin/categories/${two.id}`)).expect(204);
      expect(existsSync(fileOf(shared))).toBe(false);
    });

    it('stores product and variant pictures, and keeps those that past orders still show', async () => {
      const mainImage = await uploadImage();
      const variantImage = await uploadImage();
      const spareImage = await uploadImage();
      const sku = uniqueName('PIC').toUpperCase();

      const created = await asAdmin(ctx.http().post('/api/admin/products'))
        .send({
          name: `Pictured ${sku}`,
          published: true,
          mainImage,
          variants: [
            { name: `Pictured ${sku}`, sku, stock: 5, price: 20, tax: 10, image: variantImage },
            { name: `Pictured ${sku} B`, sku: `${sku}-B`, stock: 5, price: 20, tax: 10, image: spareImage },
          ],
        })
        .expect(201);
      expect(created.body.mainImage).toBe(mainImage);
      expect(created.body.variants[0].image).toBe(variantImage);

      const bought = created.body.variants[0].id as string;
      const order = await ctx
        .http()
        .post('/api/checkout/orders')
        .send({ items: [{ variantId: bought, quantity: 1 }], shipping, contactChannel: 'email' })
        .expect(201);
      expect(order.body.items[0].image).toBe(variantImage);

      await asAdmin(ctx.http().delete(`/api/admin/products/${created.body.id}`)).expect(204);

      expect(existsSync(fileOf(mainImage))).toBe(false);
      expect(existsSync(fileOf(spareImage))).toBe(false);
      expect(existsSync(fileOf(variantImage))).toBe(true);
      await ctx.http().get(variantImage).expect(200);
    });

    it('drops the old picture when a variant is changed', async () => {
      const before = await uploadImage();
      const after = await uploadImage();
      const sku = uniqueName('SWAP').toUpperCase();
      const variant = (image: string, id?: string) => ({ id, name: sku, sku, stock: 1, price: 10, image });

      const created = await asAdmin(ctx.http().post('/api/admin/products')).send({ name: sku, variants: [variant(before)] }).expect(201);
      await asAdmin(ctx.http().put(`/api/admin/products/${created.body.id}`))
        .send({ name: sku, variants: [variant(after, created.body.variants[0].id)] })
        .expect(200);

      expect(existsSync(fileOf(before))).toBe(false);
      expect(existsSync(fileOf(after))).toBe(true);
    });
  });
});
