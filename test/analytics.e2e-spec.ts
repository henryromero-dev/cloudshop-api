import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestContext, createTestApp } from './support/test-app.js';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';

describe('Analytics', () => {
  let ctx: TestContext;
  let admin: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    const login = await ctx.http().post('/api/auth/login').send({ username: 'admin', password: 'admin123' });
    admin = login.body.accessToken;
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  const hit = (path: string, userAgent = CHROME, referrer?: string) =>
    ctx.http().post('/api/analytics/hit').set('User-Agent', userAgent).send({ path, referrer });

  const summary = async (days = 7) =>
    (await ctx.http().get(`/api/admin/analytics?days=${days}`).set('Authorization', `Bearer ${admin}`).expect(200)).body;

  it('accepts a page view from anyone, without a session, and answers 204', async () => {
    await hit('/e2e-analytics-page', CHROME, 'https://www.instagram.com/baddies').expect(204);
  });

  it('answers 204 even when it drops the visit (a bot), so the caller learns nothing', async () => {
    const before = await summary();
    await hit('/e2e-bot-page', 'Googlebot/2.1').expect(204);
    const after = await summary();

    expect(after.totals.pageViews).toBe(before.totals.pageViews);
    expect(after.topPages.map((page: { path: string }) => page.path)).not.toContain('/e2e-bot-page');
  });

  it('rejects a malformed body', async () => {
    await ctx.http().post('/api/analytics/hit').set('User-Agent', CHROME).send({}).expect(400);
  });

  it('summarises visitors, pages, sources and devices for the admin', async () => {
    const before = await summary(7);
    await hit('/e2e-summary-page', IPHONE, 'https://l.facebook.com/x').expect(204);
    await hit('/e2e-summary-page', IPHONE).expect(204);

    const after = await summary(7);
    expect(after.days).toBe(7);
    expect(after.daily).toHaveLength(7);
    expect(after.totals.pageViews).toBe(before.totals.pageViews + 2);
    expect(after.topPages).toContainEqual({ path: '/e2e-summary-page', views: 2 });
    expect(after.topReferrers.map((source: { host: string }) => source.host)).toContain('l.facebook.com');
    expect(after.devices.map((item: { device: string }) => item.device)).toContain('mobile');
    // Today is the last day of the series and holds those visits.
    expect(after.daily[6].pageViews).toBeGreaterThanOrEqual(2);
  });

  it('keeps the numbers private: anonymous callers cannot read them', async () => {
    await ctx.http().get('/api/admin/analytics').expect(401);
  });

  it('refuses an out-of-range window', async () => {
    await ctx.http().get('/api/admin/analytics?days=0').set('Authorization', `Bearer ${admin}`).expect(400);
    await ctx.http().get('/api/admin/analytics?days=9999').set('Authorization', `Bearer ${admin}`).expect(400);
  });
});
