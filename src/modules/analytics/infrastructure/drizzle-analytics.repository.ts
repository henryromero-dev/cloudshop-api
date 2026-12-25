import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { Database } from '../../../database/database.service.js';
import { pageViews } from '../../../database/schema.js';
import { AnalyticsRepository, AnalyticsSummary, DailyTraffic, DeviceKind, PageView, ReferralMetric } from '../domain/analytics.js';

/** Days are the store's days (Venezuela), not UTC's: an evening visit must not land on tomorrow. */
const STORE_TIME_ZONE = 'America/Caracas';
const TOP = 10;

@Injectable()
export class DrizzleAnalyticsRepository extends AnalyticsRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async record(view: PageView): Promise<void> {
    await this.database.client.insert(pageViews).values(view);
  }

  public async summarize(days: number): Promise<AnalyticsSummary> {
    const db = this.database.client;
    // First instant of the first day of the range, in the store's time zone.
    const since = sql`((now() at time zone ${STORE_TIME_ZONE})::date - ${days - 1}::int)::timestamp at time zone ${STORE_TIME_ZONE}`;

    const daily = await db.execute<{ day: string; visitors: number; page_views: number }>(sql`
      select to_char(series.day, 'YYYY-MM-DD') as day,
             coalesce(traffic.visitors, 0)::int as visitors,
             coalesce(traffic.page_views, 0)::int as page_views
      from generate_series(
        (now() at time zone ${STORE_TIME_ZONE})::date - ${days - 1}::int,
        (now() at time zone ${STORE_TIME_ZONE})::date,
        interval '1 day'
      ) as series(day)
      left join (
        select (created_at at time zone ${STORE_TIME_ZONE})::date as day,
               count(distinct visitor_hash) as visitors,
               count(*) as page_views
        from page_views
        where created_at >= ${since}
        group by 1
      ) traffic on traffic.day = series.day::date
      order by series.day
    `);

    const pages = await db.execute<{ path: string; views: number }>(sql`
      select path, count(*)::int as views
      from page_views
      where created_at >= ${since}
      group by path
      order by views desc, path
      limit ${TOP}
    `);

    const referrers = await db.execute<{ host: string; views: number }>(sql`
      select referrer_host as host, count(*)::int as views
      from page_views
      where created_at >= ${since} and referrer_host is not null
      group by referrer_host
      order by views desc, host
      limit ${TOP}
    `);

    const devices = await db.execute<{ device: DeviceKind; visitors: number }>(sql`
      select device, count(*)::int as visitors
      from (
        select distinct (created_at at time zone ${STORE_TIME_ZONE})::date as day, visitor_hash, device
        from page_views
        where created_at >= ${since}
      ) unique_visits
      group by device
      order by visitors desc
    `);

    const referralClicks = await db.execute<{
      code: string;
      clicks: number;
      unique_visitors: number;
      conversions: number;
    }>(sql`
      with click_stats as (
        select referral_code as code,
               count(*)::int as clicks,
               count(distinct visitor_hash)::int as unique_visitors
        from page_views
        where created_at >= ${since} and referral_code is not null
        group by referral_code
      ),
      redemption_stats as (
        select upper(code_snapshot) as code,
               count(*)::int as conversions
        from promo_redemptions
        where created_at >= ${since} and status <> 'cancelled'
        group by upper(code_snapshot)
      )
      select c.code,
             c.clicks,
             c.unique_visitors,
             coalesce(r.conversions, 0)::int as conversions
      from click_stats c
      left join redemption_stats r on r.code = c.code
      order by c.clicks desc, c.code
      limit ${TOP}
    `);

    const series: DailyTraffic[] = daily.rows.map((row) => ({
      date: row.day,
      visitors: row.visitors,
      pageViews: row.page_views,
    }));
    const referrals: ReferralMetric[] = referralClicks.rows.map((row) => ({
      code: row.code,
      clicks: row.clicks,
      uniqueVisitors: row.unique_visitors,
      conversions: row.conversions,
    }));
    return {
      days,
      totals: {
        visitors: series.reduce((sum, day) => sum + day.visitors, 0),
        pageViews: series.reduce((sum, day) => sum + day.pageViews, 0),
      },
      daily: series,
      topPages: pages.rows,
      topReferrers: referrers.rows,
      devices: devices.rows,
      referralClicks: referrals,
    };
  }
}
