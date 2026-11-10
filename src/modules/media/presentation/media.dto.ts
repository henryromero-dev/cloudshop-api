import { Type } from 'class-transformer';
import { IsDate, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageQueryDto } from '../../../common/presentation/page-query.dto.js';

export class LibraryQueryDto extends PageQueryDto {
  @IsOptional() @IsString() @MaxLength(80) public q?: string;
  @IsOptional() @Type(() => Date) @IsDate() public from?: Date;
  @IsOptional() @Type(() => Date) @IsDate() public to?: Date;
}
