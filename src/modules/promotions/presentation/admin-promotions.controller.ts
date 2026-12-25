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
import { CurrentUser, Roles } from '../../../common/auth/decorators.js';
import { UserRole } from '../../../common/auth/roles.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { PageQueryDto } from '../../../common/presentation/page-query.dto.js';
import { PromotionsService } from '../application/promotions.service.js';
import {
  CancelRedemptionDto,
  CreatePayoutDto,
  PayoutsQueryDto,
  PromoCodesQueryDto,
  RedemptionsQueryDto,
  SavePromoCodeDto,
  SavePromoterDto,
} from './promotions.dto.js';

@ApiTags('admin / promoters')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/promoters')
export class AdminPromotersController {
  constructor(private readonly promotions: PromotionsService) {}

  @Get()
  public list(@Query() query: PageQueryDto) {
    return this.promotions.listPromoters(query);
  }

  @Get('all')
  public listAll() {
    return this.promotions.listAllPromoters();
  }

  @Get(':id')
  public get(@Param('id', ParseUUIDPipe) id: string) {
    return this.promotions.getPromoter(id);
  }

  @Post()
  public create(
    @Body() body: SavePromoterDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.promotions.createPromoter(body, user.username);
  }

  @Put(':id')
  public update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SavePromoterDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.promotions.updatePromoter(id, body, user.username);
  }

  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete(':id')
  public delete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.promotions.deletePromoter(id, user.username);
  }
}

@ApiTags('admin / promo-codes')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/promo-codes')
export class AdminPromoCodesController {
  constructor(private readonly promotions: PromotionsService) {}

  @Get()
  public list(@Query() query: PromoCodesQueryDto) {
    return this.promotions.listPromoCodes(query);
  }

  @Get(':id')
  public get(@Param('id', ParseUUIDPipe) id: string) {
    return this.promotions.getPromoCode(id);
  }

  @Post()
  public create(
    @Body() body: SavePromoCodeDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.promotions.createPromoCode(body, user.username);
  }

  @Put(':id')
  public update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SavePromoCodeDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.promotions.updatePromoCode(id, body, user.username);
  }

  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete(':id')
  public delete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.promotions.deletePromoCode(id, user.username);
  }
}

@ApiTags('admin / promo-redemptions')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/promo-redemptions')
export class AdminPromoRedemptionsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Get()
  public list(@Query() query: RedemptionsQueryDto) {
    return this.promotions.listRedemptions(query);
  }

  @HttpCode(HttpStatus.OK)
  @Post(':id/approve')
  public approve(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.promotions.approveRedemption(id, user.username);
  }

  @HttpCode(HttpStatus.OK)
  @Post(':id/cancel')
  public cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CancelRedemptionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.promotions.cancelRedemption(
      id,
      body.reason ?? '',
      user.username,
    );
  }
}

@ApiTags('admin / promoter-payouts')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/promoter-payouts')
export class AdminPromoterPayoutsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Get()
  public list(@Query() query: PayoutsQueryDto) {
    return this.promotions.listPayouts(query);
  }

  @Post()
  public create(
    @Body() body: CreatePayoutDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.promotions.createPayout(body, user.username);
  }
}
