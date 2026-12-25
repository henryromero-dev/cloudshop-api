import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/auth/decorators.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { PromotionsService } from '../application/promotions.service.js';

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
}
