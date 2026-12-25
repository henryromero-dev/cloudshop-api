import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp, uniqueName } from './support/test-app.js';

describe('Catalog', () => {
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

  describe('storefront', () => {
    it('lists reference data and categories publicly', async () => {
      const colors = await ctx.http().get('/api/reference-data/colors').expect(200);
      expect(colors.body.length).toBeGreaterThan(0);
      expect(colors.body[0]).toEqual(expect.objectContaining({ hex: expect.any(String) }));

      const sizes = await ctx.http().get('/api/reference-data/sizes').expect(200);
      // Sizes come in wearing order, not alphabetical, and everything is named in Spanish.
      expect(sizes.body.map((size: { code: string }) => size.code)).toEqual(['XS', 'S', 'M', 'L', 'XL', 'XXL', 'ÚNICA']);
      expect(sizes.body.map((size: { name: string }) => size.name)).toContain('Mediana');
      const names = colors.body.map((color: { name: string }) => color.name);
      expect(names).toEqual(expect.arrayContaining(['Negro', 'Blanco', 'Azul marino', 'Verde oliva', 'Arena', 'Multicolor']));
      expect(names).not.toEqual(expect.arrayContaining(['Black']));
      expect(colors.body).toHaveLength(23);
      const genders = await ctx.http().get('/api/reference-data/genders').expect(200);
      expect(genders.body.map((gender: { code: string; name: string }) => [gender.code, gender.name])).toEqual([
        ['M', 'Hombre'],
        ['F', 'Mujer'],
      ]);
      const agencies = await ctx.http().get('/api/reference-data/mrw-agencies').expect(200);
      expect(agencies.body).toEqual(
        expect.arrayContaining([expect.objectContaining({ code: '0101000', state: 'Distrito Capital' })]),
      );

      const featured = await ctx.http().get('/api/categories/featured?limit=2').expect(200);
      expect(featured.body).toHaveLength(2);
    });

    it('searches published products and filters by gender and name', async () => {
      const women = await ctx.http().get('/api/products?genderCode=F&pageSize=50').expect(200);
      expect(women.body.total).toBeGreaterThan(0);
      for (const product of women.body.items) {
        expect(product.variants.some((variant: { gender: { code: string } }) => variant.gender.code === 'F')).toBe(true);
      }

      const byName = await ctx.http().get('/api/products?productName=hoodie&pageSize=50').expect(200);
      expect(byName.body.items.every((product: { name: string }) => /hoodie/i.test(product.name))).toBe(true);
    });

    it('sorts by final price', async () => {
      const { body } = await ctx.http().get('/api/products?orderBy=price-asc&pageSize=50').expect(200);
      const cheapest = body.items.map((product: { variants: { price: number; tax: number; discount: number }[] }) =>
        Math.min(...product.variants.map((v) => v.price * (1 + v.tax / 100) * (1 - v.discount / 100))),
      );
      expect(cheapest).toEqual([...cheapest].sort((a: number, b: number) => a - b));
    });

    it('never exposes unpublished products', async () => {
      const all = await ctx.http().get('/api/products?pageSize=100').expect(200);
      expect(all.body.items.some((product: { name: string }) => product.name === 'Trail Boots')).toBe(false);

      const adminList = await asAdmin(ctx.http().get('/api/admin/products?name=Trail&published=false')).expect(200);
      expect(adminList.body.items).toHaveLength(1);
      await ctx.http().get(`/api/products/${adminList.body.items[0].id}`).expect(404);
    });

    it('rejects malformed queries', async () => {
      await ctx.http().get('/api/products?pageSize=1000').expect(400);
      await ctx.http().get('/api/products?orderBy=random').expect(400);
      await ctx.http().get('/api/products/not-a-uuid').expect(400);
    });
  });

  describe('back office', () => {
    it('manages categories', async () => {
      const code = uniqueName('CAT').toUpperCase().slice(0, 20);
      const created = await asAdmin(ctx.http().post('/api/admin/categories'))
        .send({ name: 'Test category', code, featured: true, meta: { title: 'T' } })
        .expect(201);
      expect(created.body).toMatchObject({ code, featured: true, createdBy: 'admin', meta: { title: 'T', keywords: '' } });

      await asAdmin(ctx.http().post('/api/admin/categories')).send({ name: 'Other', code }).expect(409);

      const updated = await asAdmin(ctx.http().put(`/api/admin/categories/${created.body.id}`))
        .send({ name: 'Renamed', code, featured: false })
        .expect(200);
      expect(updated.body.name).toBe('Renamed');

      await asAdmin(ctx.http().delete(`/api/admin/categories/${created.body.id}`)).expect(204);
      await asAdmin(ctx.http().get(`/api/admin/categories/${created.body.id}`)).expect(404);
    });

    it('creates, updates and deletes a product with variants', async () => {
      const categories = await ctx.http().get('/api/categories').expect(200);
      const colors = (await ctx.http().get('/api/reference-data/colors')).body;
      const sizes = (await ctx.http().get('/api/reference-data/sizes')).body;
      const sku = uniqueName('SKU').toUpperCase();

      const variant = (suffix: string, extra: object = {}) => ({
        name: `Test tee ${suffix}`,
        sku: `${sku}-${suffix}`,
        stock: 12,
        price: 20,
        discount: 10,
        tax: 8,
        image: 'https://cdn.example.com/tee.webp',
        colorId: colors[0].id,
        sizeId: sizes[0].id,
        ...extra,
      });
      const body = {
        name: 'Test tee',
        brand: 'Nimbus',
        published: true,
        categoryIds: [categories.body[0].id],
        variants: [variant('A'), variant('B')],
      };

      const created = await asAdmin(ctx.http().post('/api/admin/products')).send(body).expect(201);
      expect(created.body.variants).toHaveLength(2);
      expect(created.body.variants[0].isMain).toBe(true);
      expect(created.body.categoryIds).toEqual([categories.body[0].id]);
      await ctx.http().get(`/api/products/${created.body.id}`).expect(200);

      const kept = created.body.variants[0];
      const updated = await asAdmin(ctx.http().put(`/api/admin/products/${created.body.id}`))
        .send({ ...body, variants: [{ ...variant('A'), id: kept.id, price: 25 }] })
        .expect(200);
      expect(updated.body.variants).toHaveLength(1);
      expect(updated.body.variants[0]).toMatchObject({ id: kept.id, price: 25 });

      await asAdmin(ctx.http().delete(`/api/admin/products/${created.body.id}`)).expect(204);
      await ctx.http().get(`/api/products/${created.body.id}`).expect(404);
    });

    it('enforces product business rules', async () => {
      const base = {
        name: 'Rules tee',
        variants: [{ name: 'V', sku: uniqueName('RULE').toUpperCase(), stock: 1, price: 5, image: 'https://cdn.example.com/img.webp' }],
      };

      const noVariants = await asAdmin(ctx.http().post('/api/admin/products')).send({ ...base, variants: [] });
      expect(noVariants.status).toBe(400);

      const noImage = await asAdmin(ctx.http().post('/api/admin/products')).send({
        ...base,
        variants: [{ ...base.variants[0], image: '' }],
      });
      expect(noImage.status).toBe(422);
      expect(noImage.body.code).toBe('variant_image_required');

      const inactiveMain = await asAdmin(ctx.http().post('/api/admin/products')).send({
        ...base,
        published: true,
        variants: [{ ...base.variants[0], active: false }],
      });
      expect(inactiveMain.status).toBe(422);
      expect(inactiveMain.body.code).toBe('main_variant_inactive');

      const duplicateSku = await asAdmin(ctx.http().post('/api/admin/products')).send({
        ...base,
        variants: [base.variants[0], { ...base.variants[0], name: 'V2' }],
      });
      expect(duplicateSku.status).toBe(422);
      expect(duplicateSku.body.code).toBe('duplicate_sku');

      const unknownCategory = await asAdmin(ctx.http().post('/api/admin/products')).send({
        ...base,
        categoryIds: ['6f1c7c7e-1b5c-4f7a-9d1e-0a8d0c4f9a11'],
      });
      expect(unknownCategory.status).toBe(422);
      expect(unknownCategory.body.code).toBe('unknown_category');
    });
  });
});
