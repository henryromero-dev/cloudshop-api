import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public, Roles } from '../../../common/auth/decorators.js';
import { UserRole } from '../../../common/auth/roles.js';
import { AnalyticsService } from '../application/analytics.service.js';
import { AnalyticsQueryDto, PageHitDto } from './analytics.dto.js';

@ApiTags('analytics')
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('hit')
  public async hit(@Body() body: PageHitDto, @Req() request: Request): Promise<void> {
    await this.analytics.track({
      path: body.path,
      referrer: body.referrer,
      referralCode: body.referralCode,
      ip: request.ip,
      userAgent: request.headers['user-agent'],
    });
  }
}

@ApiTags('admin / analytics')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/analytics')
export class AdminAnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get()
  public summary(@Query() query: AnalyticsQueryDto) {
    return this.analytics.summary(query.days);
  }
}
