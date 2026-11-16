import { Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/auth/decorators.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { toPublicProduct } from '../../catalog/presentation/public-views.js';
import { WishlistService } from '../application/wishlist.service.js';

@ApiTags('wishlist')
@ApiBearerAuth()
@Controller('wishlist')
export class WishlistController {
  constructor(private readonly wishlist: WishlistService) {}

  @Get()
  public async list(@CurrentUser() user: AuthenticatedUser) {
    return (await this.wishlist.list(user.id)).map(toPublicProduct);
  }

  @HttpCode(HttpStatus.NO_CONTENT)
  @Put(':productId')
  public add(@Param('productId', ParseUUIDPipe) productId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.wishlist.add(user.id, productId);
  }

  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete(':productId')
  public remove(@Param('productId', ParseUUIDPipe) productId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.wishlist.remove(user.id, productId);
  }
}
