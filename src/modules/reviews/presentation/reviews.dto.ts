import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { PageQueryDto } from '../../../common/presentation/page-query.dto.js';
import { MAX_COMMENT, MAX_REPLY, MAX_TITLE, ReviewDraft, ReviewVisibility } from '../domain/review.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ReviewBodyDto implements ReviewDraft {
  @IsInt() @Min(1) @Max(5) public rating!: number;

  @Transform(trim) @IsString() @MaxLength(MAX_TITLE) public title: string = '';

  @Transform(trim) @IsString() @MaxLength(MAX_COMMENT) public comment: string = '';
}

export class ReviewTextDto {
  @Transform(trim) @IsString() @MaxLength(MAX_TITLE) public title: string = '';

  @Transform(trim) @IsString() @MaxLength(MAX_COMMENT) public comment: string = '';
}

export class ReviewsQueryDto extends PageQueryDto {
  /** Only the reviews with this many stars. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5) public rating?: number;
}

export class AdminReviewsQueryDto extends PageQueryDto {
  @IsOptional() @IsEnum(ReviewVisibility) public visibility: ReviewVisibility = ReviewVisibility.All;

  @IsOptional() @IsUUID() public productId?: string;
}

export class HiddenBodyDto {
  @IsBoolean() public hidden!: boolean;
}

export class ReplyBodyDto {
  @Transform(trim)
  @ValidateIf((dto: ReplyBodyDto) => dto.reply !== null && dto.reply !== '')
  @IsString()
  @MaxLength(MAX_REPLY)
  public reply!: string | null;
}
