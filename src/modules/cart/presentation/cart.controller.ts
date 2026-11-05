import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public } from '../../../common/auth/decorators.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { CartService } from '../application/cart.service.js';
import { CartBodyDto } from './cart.dto.js';

@ApiTags('cart')
@ApiBearerAuth()
@Controller('cart')
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  public get(@CurrentUser() user: AuthenticatedUser) {
    return this.cart.get(user.id);
  }

  @Put()
  public replace(@Body() body: CartBodyDto, @CurrentUser() user: AuthenticatedUser) {
    return this.cart.replace(user.id, body.items);
  }

  /** Sums the given items into the saved cart: used when a guest signs in or registers with a cart already built. */
  @Post('merge')
  public merge(@Body() body: CartBodyDto, @CurrentUser() user: AuthenticatedUser) {
    return this.cart.merge(user.id, body.items);
  }

  /** Prices a cart that lives in the visitor's browser (no account needed): drops what cannot be bought and trims to the stock. */
  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('price')
  public price(@Body() body: CartBodyDto) {
    return this.cart.price(body.items);
  }

  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete()
  public clear(@CurrentUser() user: AuthenticatedUser) {
    return this.cart.clear(user.id);
  }
}
