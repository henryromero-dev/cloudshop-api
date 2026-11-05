import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, Roles } from '../../../common/auth/decorators.js';
import { UserRole } from '../../../common/auth/roles.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { PageQueryDto } from '../../../common/presentation/page-query.dto.js';
import { CategoriesService } from '../application/categories.service.js';
import { CategoryBodyDto, LimitQueryDto } from './category.dto.js';
import { toPublicCategory } from './public-views.js';

@ApiTags('categories')
@Public()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  public async list() {
    return (await this.categories.listAll()).map(toPublicCategory);
  }

  @Get('featured')
  public async featured(@Query() query: LimitQueryDto) {
    return (await this.categories.listFeatured(query.limit)).map(toPublicCategory);
  }

  @Get(':id')
  public async get(@Param('id', ParseUUIDPipe) id: string) {
    return toPublicCategory(await this.categories.get(id));
  }
}

@ApiTags('admin / categories')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/categories')
export class AdminCategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  public list(@Query() query: PageQueryDto) {
    return this.categories.listPage(query);
  }

  @Get(':id')
  public get(@Param('id', ParseUUIDPipe) id: string) {
    return this.categories.get(id);
  }

  @Post()
  public create(@Body() body: CategoryBodyDto, @CurrentUser() user: AuthenticatedUser) {
    return this.categories.create(body, user.username);
  }

  @Put(':id')
  public update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CategoryBodyDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.categories.update(id, body, user.username);
  }

  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete(':id')
  public remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.categories.remove(id, user.username);
  }
}
