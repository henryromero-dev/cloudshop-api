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
import { ProductsService } from '../application/products.service.js';
import { LimitQueryDto } from './category.dto.js';
import { toPublicPage, toPublicProduct } from './public-views.js';
import {
  AdminProductQueryDto,
  ProductBodyDto,
  ShopQueryDto,
  VariantOptionsQueryDto,
} from './product.dto.js';

@ApiTags('products')
@Public()
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  /** Storefront search: only published products with at least one active variant matching the filters. */
  @Get()
  public async search(@Query() query: ShopQueryDto) {
    return toPublicPage(await this.products.search(query), toPublicProduct);
  }

  @Get('featured')
  public async featured(@Query() query: LimitQueryDto) {
    return (await this.products.featured(query.limit)).map(toPublicProduct);
  }

  @Get('new')
  public async newest(@Query() query: LimitQueryDto) {
    return (await this.products.newest(query.limit)).map(toPublicProduct);
  }

  @Get(':id')
  public async get(@Param('id', ParseUUIDPipe) id: string) {
    return toPublicProduct(await this.products.getPublished(id));
  }
}

@ApiTags('admin / products')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/products')
export class AdminProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  public list(@Query() query: AdminProductQueryDto) {
    const { page, pageSize, ...filter } = query;
    return this.products.listPage({ page, pageSize }, filter);
  }

  @Get(':id')
  public get(@Param('id', ParseUUIDPipe) id: string) {
    return this.products.get(id);
  }

  @Post()
  public create(@Body() body: ProductBodyDto, @CurrentUser() user: AuthenticatedUser) {
    return this.products.create(body, user.username);
  }

  @Put(':id')
  public update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ProductBodyDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.products.update(id, body, user.username);
  }

  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete(':id')
  public remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.products.remove(id, user.username);
  }
}

@ApiTags('admin / variants')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/variants')
export class AdminVariantsController {
  constructor(private readonly products: ProductsService) {}

  /** Active variants matching a name fragment, used by the order form's product picker. */
  @Get('options')
  public options(@Query() query: VariantOptionsQueryDto) {
    return this.products.variantOptions(query.query);
  }
}
