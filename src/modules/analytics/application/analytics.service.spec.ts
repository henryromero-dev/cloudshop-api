import { beforeEach, describe, expect, it } from 'vitest';
import { AnalyticsRepository, AnalyticsSummary, PageView } from '../domain/analytics.js';
import { AnalyticsService, cleanPath, deviceOf, hostOf } from './analytics.service.js';

class InMemoryAnalytics extends AnalyticsRepository {
  public readonly views: PageView[] = [];

  public async record(view: PageView) {
    this.views.push(view);
  }
  public async summarize(days: number): Promise<AnalyticsSummary> {
    return {
      days,
      totals: { visitors: 0, pageViews: 0 },
      daily: [],
      topPages: [],
      topReferrers: [],
      devices: [],
      referralClicks: [],
    };
  }
}

const settings = (values: Record<string, unknown>) => ({ get: (key: string) => values[key] }) as never;

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';

describe('AnalyticsService', () => {
  let repository: InMemoryAnalytics;
  let service: AnalyticsService;
  const day = new Date('2026-11-08T15:00:00Z');

  beforeEach(() => {
    repository = new InMemoryAnalytics();
    service = new AnalyticsService(repository, settings({ JWT_SECRET: 's'.repeat(32), STOREFRONT_URL: 'https://baddies.shop' }));
  });

  it('stores the page, the device and the source of a normal visit', async () => {
    const stored = await service.track(
      { path: '/shop', referrer: 'https://www.google.com/search?q=baddies', ip: '1.2.3.4', userAgent: IPHONE },
      day,
    );

    expect(stored).toBe(true);
    expect(repository.views).toEqual([
      {
        visitorHash: expect.stringMatching(/^[0-9a-f]{32}$/),
        path: '/shop',
        referrerHost: 'google.com',
        referralCode: null,
        device: 'mobile',
      },
    ]);
  });

  it('normalizes valid referral codes and ignores malformed ones', async () => {
    await service.track(
      { path: '/shop', referralCode: ' maria-10 ', ip: '1.2.3.4', userAgent: CHROME },
      day,
    );
    await service.track(
      { path: '/shop', referralCode: 'bad code!', ip: '1.2.3.4', userAgent: CHROME },
      day,
    );

    expect(repository.views.map((view) => view.referralCode)).toEqual(['MARIA-10', null]);
  });

  it('keeps the query string out of the stored path', async () => {
    await service.track({ path: '/shop?categoryId=7&q=vestido#top', ip: '1.1.1.1', userAgent: CHROME }, day);
    expect(repository.views[0].path).toBe('/shop');
  });

  it('does not count internal navigation as a source', async () => {
    await service.track({ path: '/', referrer: 'https://baddies.shop/shop', ip: '1.1.1.1', userAgent: CHROME }, day);
    await service.track({ path: '/', referrer: 'not a url', ip: '1.1.1.1', userAgent: CHROME }, day);
    expect(repository.views.map((view) => view.referrerHost)).toEqual([null, null]);
  });

  it('drops bots, missing user agents, the admin area and malformed paths', async () => {
    const dropped = await Promise.all([
      service.track({ path: '/', ip: '1.1.1.1', userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1)' }, day),
      service.track({ path: '/', ip: '1.1.1.1', userAgent: 'HeadlessChrome/126.0' }, day),
      service.track({ path: '/', ip: '1.1.1.1' }, day),
      service.track({ path: '/backoffice/dashboard', ip: '1.1.1.1', userAgent: CHROME }, day),
      service.track({ path: 'shop', ip: '1.1.1.1', userAgent: CHROME }, day),
      service.track({ path: '//evil.test', ip: '1.1.1.1', userAgent: CHROME }, day),
      service.track({ path: `/${'a'.repeat(400)}`, ip: '1.1.1.1', userAgent: CHROME }, day),
    ]);

    expect(dropped).toEqual(Array(7).fill(false));
    expect(repository.views).toHaveLength(0);
  });

  describe('visitor identity', () => {
    const hashOf = async (ip: string, userAgent: string, when: Date) => {
      repository.views.length = 0;
      await service.track({ path: '/', ip, userAgent }, when);
      return repository.views[0].visitorHash;
    };

    it('is the same for one visitor during a day and different between visitors', async () => {
      const morning = await hashOf('1.1.1.1', CHROME, new Date('2026-11-08T10:00:00Z'));
      const evening = await hashOf('1.1.1.1', CHROME, new Date('2026-11-08T22:00:00Z'));

      expect(evening).toBe(morning);
      expect(await hashOf('2.2.2.2', CHROME, day)).not.toBe(morning);
      expect(await hashOf('1.1.1.1', IPHONE, day)).not.toBe(morning);
    });

    it('changes every day, so one person cannot be followed across days', async () => {
      const today = await hashOf('1.1.1.1', CHROME, new Date('2026-11-08T10:00:00Z'));
      const tomorrow = await hashOf('1.1.1.1', CHROME, new Date('2026-11-09T10:00:00Z'));
      expect(tomorrow).not.toBe(today);
    });

    it('does not contain the address it was made from', async () => {
      expect(await hashOf('203.0.113.9', CHROME, day)).not.toContain('203');
    });
  });
});

describe('analytics helpers', () => {
  it('reads the device from the user agent', () => {
    expect(deviceOf(IPHONE)).toBe('mobile');
    expect(deviceOf('Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36')).toBe('mobile');
    expect(deviceOf('Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X)')).toBe('tablet');
    expect(deviceOf('Mozilla/5.0 (Linux; Android 14; SM-X710) Safari/537.36')).toBe('tablet');
    expect(deviceOf(CHROME)).toBe('desktop');
  });

  it('cleans paths and hosts', () => {
    expect(cleanPath('/product/abc?x=1')).toBe('/product/abc');
    expect(cleanPath('')).toBeNull();
    expect(hostOf('https://WWW.Instagram.com/p/1')).toBe('instagram.com');
    expect(hostOf(undefined)).toBeNull();
  });
});
