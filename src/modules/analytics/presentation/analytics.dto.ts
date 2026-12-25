import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import { MAX_RANGE_DAYS } from '../domain/analytics.js';

export class PageHitDto {
  /** Path of the page opened, e.g. `/shop` or `/product/abc`. The query string is not wanted and is dropped. */
  @IsString()
  @Length(1, 600)
  public path!: string;

  /** `document.referrer` of the page, when it came from another site. */
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  public referrer?: string;

  /** Optional `?ref=` promo code present on the landing URL. */
  @IsOptional()
  @IsString()
  @MaxLength(32)
  public referralCode?: string;
}

export class AnalyticsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_RANGE_DAYS)
  public days: number = 30;
}
