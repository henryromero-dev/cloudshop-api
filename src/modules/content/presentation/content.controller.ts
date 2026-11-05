import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, Roles } from '../../../common/auth/decorators.js';
import { UserRole } from '../../../common/auth/roles.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { ContentService } from '../application/content.service.js';
import { SaveContentDto } from './content.dto.js';

@ApiTags('content')
@Public()
@Controller('content')
export class ContentController {
  constructor(private readonly content: ContentService) {}

  /** Every customized text of the storefront; anything not listed uses the default text of the app. */
  @Get()
  public overrides() {
    return this.content.overrides();
  }
}

@ApiTags('admin / content')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/content')
export class AdminContentController {
  constructor(private readonly content: ContentService) {}

  @Put()
  public save(
    @Body() body: SaveContentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.content.set(body.key, body.lang, body.value, user.username);
  }
}
