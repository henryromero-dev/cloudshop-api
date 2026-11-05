import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/auth/decorators.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { CustomerDetailsDto } from '../../../common/presentation/customer-details.dto.js';
import { ProfileService } from '../application/profile.service.js';

@ApiTags('profile')
@ApiBearerAuth()
@Controller('profile')
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  @Get()
  public get(@CurrentUser() user: AuthenticatedUser) {
    return this.profile.get(user.id);
  }

  @Put()
  public save(@Body() body: CustomerDetailsDto, @CurrentUser() user: AuthenticatedUser) {
    return this.profile.save(user.id, body);
  }
}
