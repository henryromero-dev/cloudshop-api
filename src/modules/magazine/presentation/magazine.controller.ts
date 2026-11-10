import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, Roles } from '../../../common/auth/decorators.js';
import { UserRole } from '../../../common/auth/roles.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { MagazineService } from '../application/magazine.service.js';
import { CreatePageDto, UpdatePageDto } from './magazine.dto.js';

@ApiTags('magazine')
@Public()
@Controller('magazine')
export class MagazineController {
  constructor(private readonly magazine: MagazineService) {}

  @Get()
  public async pages() {
    const pages = await this.magazine.listPublished();
    return { pages: pages.map((page) => ({ id: page.id, title: page.title, doc: page.doc })) };
  }
}

@ApiTags('admin / magazine')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/magazine')
export class AdminMagazineController {
  constructor(private readonly magazine: MagazineService) {}

  @Get('pages')
  public list() {
    return this.magazine.listAll();
  }

  @Get('pages/:id')
  public get(@Param('id', ParseUUIDPipe) id: string) {
    return this.magazine.get(id);
  }

  @Post('pages')
  public create(@Body() body: CreatePageDto, @CurrentUser() user: AuthenticatedUser) {
    return this.magazine.create(body.title, user.username);
  }

  @Put('pages/:id')
  public update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdatePageDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.magazine.update(id, body, user.username);
  }

  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete('pages/:id')
  public remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.magazine.remove(id);
  }
}
