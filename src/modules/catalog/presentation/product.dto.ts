import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsImageReference } from '../../../common/presentation/image-reference.validator.js';
import { PageQueryDto } from '../../../common/presentation/page-query.dto.js';
import { ProductInput, ShopFilter, ShopOrderBy, VariantInput } from '../domain/product.js';

export class VariantDto implements VariantInput {
  @IsOptional() @IsUUID() public id?: string;

  @IsString() @IsNotEmpty() @MaxLength(200) public name!: string;

  @IsString() @Matches(/^[A-Za-z0-9._-]{1,64}$/, { message: 'sku may only contain letters, numbers, dots, dashes and underscores (max 64)' })
  public sku!: string;

  @IsInt() @Min(0) @Max(1_000_000) public stock!: number;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) public expectedStock?: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1_000_000) public price!: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) public discount: number = 0;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) public tax: number = 0;
  @IsOptional() @IsImageReference() public image: string = '';
  @IsOptional() @IsBoolean() public active: boolean = true;
  @IsOptional() @IsUUID() public colorId: string | null = null;
  @IsOptional() @IsUUID() public sizeId: string | null = null;
  @IsOptional() @IsUUID() public genderId: string | null = null;
}

export class ProductBodyDto implements ProductInput {
  @IsString() @IsNotEmpty() @MaxLength(200) public name!: string;
  @IsOptional() @IsString() public description: string = '';
  @IsOptional() @IsString() @MaxLength(120) public brand: string = '';
  @IsOptional() @IsNumber({ maxDecimalPlaces: 3 }) @Min(0) @Max(99_999) public weight: number = 0;
  @IsOptional() @IsBoolean() public freeShipping: boolean = false;
  @IsOptional() @IsString() @MaxLength(400) public keywords: string = '';
  @IsOptional() @IsBoolean() public published: boolean = false;
  @IsOptional() @IsBoolean() public featured: boolean = false;
  @IsOptional() @IsBoolean() public isNew: boolean = false;
  @IsOptional() @IsImageReference() public mainImage: string = '';

  @IsOptional() @IsArray() @IsUUID('all', { each: true }) public categoryIds: string[] = [];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => VariantDto)
  public variants!: VariantDto[];
}

const toBoolean = ({ value }: { value: unknown }): boolean | undefined => {
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;
  return undefined;
};

export class AdminProductQueryDto extends PageQueryDto {
  @IsOptional() @IsString() @MaxLength(200) public name?: string;
  @IsOptional() @IsString() @MaxLength(120) public brand?: string;
  @IsOptional() @Transform(toBoolean) @IsBoolean() public published?: boolean;
}

export class ShopQueryDto extends PageQueryDto implements ShopFilter {
  public override pageSize: number = 12;

  @IsOptional() @IsString() @MaxLength(200) public productName?: string;
  @IsOptional() @IsUUID() public categoryId?: string;
  @IsOptional() @IsUUID() public colorId?: string;
  @IsOptional() @IsUUID() public sizeId?: string;
  @IsOptional() @IsString() @MaxLength(8) public genderCode?: string;
  @IsOptional() @IsEnum(ShopOrderBy) public orderBy?: ShopOrderBy;
}

export class VariantOptionsQueryDto {
  @IsOptional() @IsString() @MaxLength(200) public query: string = '';
}
