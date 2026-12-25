import { createHmac } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../config/env.js';
import { AnalyticsRepository, AnalyticsSummary, DeviceKind } from '../domain/analytics.js';

/** What the browser reports for one page opened, plus what the connection itself tells. */
export interface PageHit {
  path: string;
  referrer?: string;
  referralCode?: string;
  ip?: string;
  userAgent?: string;
}

const REFERRAL_CODE_PATTERN = /^[A-Z0-9_-]{3,32}$/;

const MAX_PATH = 300;
const MAX_HOST = 120;
/** Pages of the admin area are never measured, whatever the browser claims. */
const IGNORED_PREFIXES = ['/backoffice'];
/** Crawlers and automation: they inflate the numbers and say nothing about customers. */
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|pingdom|monitor|preview|facebookexternalhit|curl|wget|python|java\/|go-http/i;

@Injectable()
export class AnalyticsService {
  private readonly secret: string;
  private readonly ownHost: string | null;

  constructor(
    private readonly repository: AnalyticsRepository,
    settings: ConfigService<Env, true>,
  ) {
    this.secret = settings.get('JWT_SECRET', { infer: true });
    this.ownHost = hostOf(settings.get('STOREFRONT_URL', { infer: true }));
  }

  /** Records the visit, or quietly drops it (bots, admin pages, malformed paths). Returns whether it was stored. */
  public async track(hit: PageHit, now: Date = new Date()): Promise<boolean> {
    const userAgent = hit.userAgent?.trim() ?? '';
    const path = cleanPath(hit.path);
    if (!userAgent || BOT.test(userAgent) || !path || IGNORED_PREFIXES.some((prefix) => path.startsWith(prefix))) {
      return false;
    }
    const referrerHost = hostOf(hit.referrer);
    await this.repository.record({
      visitorHash: this.visitorHash(hit.ip ?? '', userAgent, now),
      path,
      referrerHost: referrerHost && referrerHost !== this.ownHost ? referrerHost : null,
      referralCode: cleanReferralCode(hit.referralCode),
      device: deviceOf(userAgent),
    });
    return true;
  }

  public summary(days: number): Promise<AnalyticsSummary> {
    return this.repository.summarize(days);
  }

  /**
   * Keyed with the server secret and the calendar day, so yesterday's values cannot be matched to today's and nobody
   * can reverse a value into an address. Only the first half of the digest is kept: enough to tell visitors apart.
   */
  private visitorHash(ip: string, userAgent: string, now: Date): string {
    const day = now.toISOString().slice(0, 10);
    return createHmac('sha256', `${this.secret}:analytics:${day}`).update(`${ip}|${userAgent}`).digest('hex').slice(0, 32);
  }
}

/** Only the path counts: no query string (it can carry search terms or ids) and no fragment. */
export function cleanPath(raw: string): string | null {
  const path = raw.split(/[?#]/)[0].trim();
  return path.startsWith('/') && !path.startsWith('//') && path.length <= MAX_PATH ? path : null;
}

export function hostOf(url: string | undefined): string | null {
  if (!url) {
    return null;
  }
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    return host && host.length <= MAX_HOST ? host : null;
  } catch {
    return null;
  }
}

export function cleanReferralCode(raw: string | undefined): string | null {
  if (!raw) {
    return null;
  }
  const normalized = raw.trim().toUpperCase();
  return REFERRAL_CODE_PATTERN.test(normalized) ? normalized : null;
}

export function deviceOf(userAgent: string): DeviceKind {
  if (/ipad|tablet|kindle|silk/i.test(userAgent) || (/android/i.test(userAgent) && !/mobile/i.test(userAgent))) {
    return 'tablet';
  }
  return /mobi|iphone|ipod|android/i.test(userAgent) ? 'mobile' : 'desktop';
}
