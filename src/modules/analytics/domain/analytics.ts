export type DeviceKind = 'mobile' | 'tablet' | 'desktop';

/** One page opened by a visitor who accepted analytics. Nothing in it identifies the person. */
export interface PageView {
  /** Changes every day and cannot be traced back to an address or browser. Same person + same day = same value. */
  visitorHash: string;
  path: string;
  /** Host of the site the visitor came from, or `null` for direct visits and internal navigation. */
  referrerHost: string | null;
  /** Normalized `?ref=` promo code when the visitor landed through a referral link, or `null`. */
  referralCode: string | null;
  device: DeviceKind;
}

export interface ReferralMetric {
  code: string;
  clicks: number;
  uniqueVisitors: number;
  conversions: number;
}

export interface DailyTraffic {
  /** `YYYY-MM-DD` in the store's time zone. */
  date: string;
  visitors: number;
  pageViews: number;
}

export interface AnalyticsSummary {
  days: number;
  totals: {
    visitors: number;
    pageViews: number;
  };
  /** One entry per day of the range, in order, with zeros for quiet days. */
  daily: DailyTraffic[];
  topPages: { path: string; views: number }[];
  topReferrers: { host: string; views: number }[];
  devices: { device: DeviceKind; visitors: number }[];
  referralClicks: ReferralMetric[];
}

export const MAX_RANGE_DAYS = 365;

export abstract class AnalyticsRepository {
  public abstract record(view: PageView): Promise<void>;
  public abstract summarize(days: number): Promise<AnalyticsSummary>;
}
