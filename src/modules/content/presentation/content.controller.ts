import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, Roles } from '../../../common/auth/decorators.js';
import { UserRole } from '../../../common/auth/roles.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { ContentService } from '../application/content.service.js';
import { SettingsService } from '../../settings/application/settings.service.js';
import { SaveContactDto } from './contact.dto.js';
import { SaveContentDto } from './content.dto.js';
import { SaveMaintenanceDto } from './maintenance.dto.js';
import { SaveSocialLinksDto } from './social-links.dto.js';

@ApiTags('content')
@Public()
@Controller('content')
export class ContentController {
  constructor(
    private readonly content: ContentService,
    private readonly settings: SettingsService,
  ) {}

  /** Every customized text of the storefront; anything not listed uses the default text of the app. */
  @Get()
  public overrides() {
    return this.content.overrides();
  }

  /** The footer's social links; a network with no address is `null` and is not shown. */
  @Get('social')
  public socialLinks() {
    return this.settings.socialLinks();
  }

  /** The store's public contact details; a field that is not set is `null` and is not shown. */
  @Get('contact')
  public contact() {
    return this.settings.contactInfo();
  }

  /** Whether the storefront is "under construction" for visitors. The storefront reads it before drawing anything. */
  @Get('maintenance')
  public async maintenance() {
    return { enabled: await this.settings.maintenance() };
  }
}

@ApiTags('admin / content')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/content')
export class AdminContentController {
  constructor(
    private readonly content: ContentService,
    private readonly settings: SettingsService,
  ) {}

  @Put('maintenance')
  public async saveMaintenance(
    @Body() body: SaveMaintenanceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return { enabled: await this.settings.updateMaintenance(body.enabled, user.username) };
  }

  @Put('contact')
  public saveContact(
    @Body() body: SaveContactDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.settings.updateContactInfo(body, user.username);
  }

  @Put('social')
  public saveSocialLinks(
    @Body() body: SaveSocialLinksDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.settings.updateSocialLinks(body, user.username);
  }

  @Put()
  public save(
    @Body() body: SaveContentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.content.set(body.key, body.lang, body.value, user.username);
  }
}
