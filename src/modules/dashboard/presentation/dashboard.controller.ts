import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../common/auth/decorators.js';
import { UserRole } from '../../../common/auth/roles.js';
import { DashboardRepository } from '../domain/dashboard.js';

@ApiTags('admin / dashboard')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardRepository) {}

  @Get()
  public stats() {
    return this.dashboard.getStats();
  }
}
