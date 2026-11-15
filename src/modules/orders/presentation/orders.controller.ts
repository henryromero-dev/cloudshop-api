import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../../common/auth/decorators.js';
import { UserRole } from '../../../common/auth/roles.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { PageQueryDto } from '../../../common/presentation/page-query.dto.js';
import { CheckoutService } from '../application/checkout.service.js';
import { OrderChatService } from '../application/order-chat.service.js';
import { OrdersAdminService } from '../application/orders-admin.service.js';
import { AdminOrderBodyDto } from './orders.dto.js';

@ApiTags('orders')
@ApiBearerAuth()
@Controller('orders')
export class MyOrdersController {
  constructor(
    private readonly checkout: CheckoutService,
    private readonly chat: OrderChatService,
  ) {}

  /** Orders placed while signed in. */
  @Get('mine')
  public mine(@CurrentUser() user: AuthenticatedUser) {
    return this.checkout.listMine(user.id);
  }

  @Get('mine/unread-messages')
  public unreadMessages(@CurrentUser() user: AuthenticatedUser) {
    return this.chat.unreadForCustomer(user);
  }
}

@ApiTags('admin / orders')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(private readonly orders: OrdersAdminService) {}

  @Get()
  public list(@Query() query: PageQueryDto) {
    return this.orders.listPage(query);
  }

  @Get(':id/pdf')
  public async pdf(@Param('id', ParseUUIDPipe) id: string) {
    const pdf = await this.orders.pdf(id);
    return new StreamableFile(pdf.data, {
      type: 'application/pdf',
      disposition: `attachment; filename="${pdf.filename}"`,
      length: pdf.data.length,
    });
  }

  @Get(':id')
  public get(@Param('id', ParseUUIDPipe) id: string) {
    return this.orders.get(id);
  }

  @Post()
  public create(
    @Body() body: AdminOrderBodyDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.orders.create(body, user.username);
  }

  @Put(':id')
  public update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AdminOrderBodyDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.orders.update(id, body, user.username);
  }
}
