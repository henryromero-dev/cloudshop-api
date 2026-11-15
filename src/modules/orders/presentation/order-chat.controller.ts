import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser, Roles } from '../../../common/auth/decorators.js';
import { UserRole } from '../../../common/auth/roles.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { PageQueryDto } from '../../../common/presentation/page-query.dto.js';
import { OrderChatService } from '../application/order-chat.service.js';
import { SendMessageDto } from './orders.dto.js';

const SEND_THROTTLE = { default: { limit: 20, ttl: 60_000 } };

const privateImage = (data: Buffer, response: Response): StreamableFile => {
  response.set({ 'Cache-Control': 'private, no-store' });
  return new StreamableFile(data, { type: 'image/webp', length: data.length });
};

@ApiTags('order chat')
@ApiBearerAuth()
@Controller('orders/:orderId/messages')
export class OrderChatController {
  constructor(private readonly chat: OrderChatService) {}

  @Get()
  public list(@Param('orderId', ParseUUIDPipe) orderId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.chat.conversationForCustomer(orderId, user);
  }

  @ApiConsumes('multipart/form-data')
  @Throttle(SEND_THROTTLE)
  @UseInterceptors(FileInterceptor('image'))
  @Post()
  public send(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: SendMessageDto,
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() image?: Express.Multer.File,
  ) {
    return this.chat.sendAsCustomer(orderId, user, { body: body.body, image: image?.buffer });
  }

  @HttpCode(HttpStatus.OK)
  @Post('read')
  public read(@Param('orderId', ParseUUIDPipe) orderId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.chat.markReadAsCustomer(orderId, user);
  }

  @Get(':messageId/image')
  public async image(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    return privateImage(await this.chat.attachmentForCustomer(orderId, messageId, user), response);
  }
}

@ApiTags('admin / order chat')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/orders/:orderId/messages')
export class AdminOrderChatController {
  constructor(private readonly chat: OrderChatService) {}

  @Get()
  public list(@Param('orderId', ParseUUIDPipe) orderId: string) {
    return this.chat.conversationForAdmin(orderId);
  }

  @ApiConsumes('multipart/form-data')
  @Throttle(SEND_THROTTLE)
  @UseInterceptors(FileInterceptor('image'))
  @Post()
  public send(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: SendMessageDto,
    @UploadedFile() image?: Express.Multer.File,
  ) {
    return this.chat.sendAsAdmin(orderId, { body: body.body, image: image?.buffer });
  }

  @HttpCode(HttpStatus.OK)
  @Post('read')
  public read(@Param('orderId', ParseUUIDPipe) orderId: string) {
    return this.chat.markReadAsAdmin(orderId);
  }

  @Get(':messageId/image')
  public async image(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    return privateImage(await this.chat.attachmentForAdmin(orderId, messageId), response);
  }
}

@ApiTags('admin / order chat')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/messages')
export class AdminMessagesController {
  constructor(private readonly chat: OrderChatService) {}

  @Get('inbox')
  public inbox(@Query() query: PageQueryDto) {
    return this.chat.inbox(query);
  }

  @Get('unread')
  public unread() {
    return this.chat.unreadThreads();
  }
}
