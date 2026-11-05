import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsUUID, Max, Min, ValidateNested } from 'class-validator';
import { MAX_LINE_QUANTITY } from '../../orders/domain/checkout.js';

const MAX_CART_LINES = 50;

export class CartItemDto {
  @IsUUID() public variantId!: string;
  @IsInt() @Min(1) @Max(MAX_LINE_QUANTITY) public quantity!: number;
}

export class CartBodyDto {
  @IsArray()
  @ArrayMaxSize(MAX_CART_LINES)
  @ValidateNested({ each: true })
  @Type(() => CartItemDto)
  public items!: CartItemDto[];
}
