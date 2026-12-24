import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../../common/auth/decorators.js';
import { UserRole } from '../../../common/auth/roles.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { SettingsService } from '../application/settings.service.js';
import { SavePagoMovilAccountDto, SaveSettingsDto, SaveShippingPolicyDto } from './settings.dto.js';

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

  @Get('shipping')
  public shipping() {
    return this.settings.shippingPolicy();
  }

  @Put('shipping')
  public saveShipping(
    @Body() body: SaveShippingPolicyDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.settings.updateShippingPolicy(body, user.username);
  }

  @Get('pago-movil')
  public pagoMovil() {
    return this.settings.pagoMovilAccount();
  }

  @Put('pago-movil')
  public savePagoMovil(
    @Body() body: SavePagoMovilAccountDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.settings.updatePagoMovilAccount(body, user.username);
  }
}
