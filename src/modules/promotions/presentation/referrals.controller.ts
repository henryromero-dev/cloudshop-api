import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/auth/decorators.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { PageQueryDto } from '../../../common/presentation/page-query.dto.js';
import { PromotionsService } from '../application/promotions.service.js';
import { MyRedemptionsQueryDto } from './promotions.dto.js';

@ApiTags('referrals')
@ApiBearerAuth()
@Controller('referrals')
export class ReferralsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Get('status')
  public status(@CurrentUser() user: AuthenticatedUser) {
    return this.promotions.getStatusForUser(user.id);
  }

  @Get('me')
  public me(@CurrentUser() user: AuthenticatedUser) {
    return this.promotions.getMyDashboard(user.id);
  }

  @Get('me/redemptions')
  public myRedemptions(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: MyRedemptionsQueryDto,
  ) {
    return this.promotions.listMyRedemptions(user.id, query);
  }

  @Get('me/payouts')
  public myPayouts(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PageQueryDto,
  ) {
    return this.promotions.listMyPayouts(user.id, query);
  }
}
