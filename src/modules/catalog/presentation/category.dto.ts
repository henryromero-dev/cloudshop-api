import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsImageReference } from '../../../common/presentation/image-reference.validator.js';
import { CategoryInput } from '../domain/category.js';

export class CategoryMetaDto {
  @IsOptional() @IsString() @MaxLength(200) public title: string = '';
  @IsOptional() @IsString() @MaxLength(400) public keywords: string = '';
  @IsOptional() @IsString() public description: string = '';
}

export class CategoryBodyDto implements CategoryInput {
  @IsString() @IsNotEmpty() @MaxLength(120) public name!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,32}$/, { message: 'code may only contain letters, numbers, dashes and underscores (max 32)' })
  public code!: string;

  @IsOptional() @IsString() public description: string = '';

  /** Url returned by `POST /admin/media/images` (or an http(s) url). Pass `null` to clear it. */
  @IsOptional() @IsImageReference() public image: string | null = null;

  @IsOptional() @IsBoolean() public featured: boolean = false;

  @IsOptional()
  @ValidateNested()
  @Type(() => CategoryMetaDto)
  public meta: CategoryMetaDto = new CategoryMetaDto();
}

export class LimitQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  public limit: number = 4;
}
