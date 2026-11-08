import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { CustomerDetailsDto } from '../../../common/presentation/customer-details.dto.js';
import { MAX_LINE_QUANTITY } from '../domain/checkout.js';
import { ContactChannel, OrderStatus } from '../domain/order.js';

const MAX_CART_LINES = 50;

export class CartItemDto {
  @IsUUID() public variantId!: string;
  @IsInt() @Min(1) @Max(MAX_LINE_QUANTITY) public quantity!: number;
}

export class QuoteRequestDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_CART_LINES)
  @ValidateNested({ each: true })
  @Type(() => CartItemDto)
  public items!: CartItemDto[];
}

export class ContactOrderRequestDto extends QuoteRequestDto {
  @ValidateNested()
  @Type(() => CustomerDetailsDto)
  public shipping!: CustomerDetailsDto;

  @IsEnum(ContactChannel) public contactChannel!: ContactChannel;
}

export class PaypalPaymentRequestDto extends QuoteRequestDto {
  @ValidateNested()
  @Type(() => CustomerDetailsDto)
  public shipping!: CustomerDetailsDto;
}

export class BinancePaymentRequestDto extends QuoteRequestDto {
  @ValidateNested()
  @Type(() => CustomerDetailsDto)
  public shipping!: CustomerDetailsDto;
}

export class AdminOrderItemDto {
  @IsUUID() public variantId!: string;
  @IsInt() @Min(1) @Max(10_000) public quantity!: number;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  public discount?: number;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  public tax?: number;
}

export class AdminOrderBodyDto {
  @IsUUID() public customerId!: string;
  @IsEnum(OrderStatus) public status!: OrderStatus;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_CART_LINES)
  @ValidateNested({ each: true })
  @Type(() => AdminOrderItemDto)
  public items!: AdminOrderItemDto[];
}
