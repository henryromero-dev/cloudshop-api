import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../../common/auth/decorators.js';
import { UserRole } from '../../../common/auth/roles.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { SettingsService } from '../application/settings.service.js';
import { SaveSettingsDto } from './settings.dto.js';

@ApiTags('admin / settings')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/settings')
export class AdminSettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  public get() {
    return this.settings.get();
  }

  @Put()
  public save(
    @Body() body: SaveSettingsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.settings.update(body, user.username);
  }
}
