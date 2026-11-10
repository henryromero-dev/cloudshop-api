import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreatePageDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) public title!: string;
}

export class UpdatePageDto {
  @IsOptional() @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) public title?: string;
  @IsOptional() @IsBoolean() public published?: boolean;
  @IsOptional() @IsObject() public doc?: Record<string, unknown>;
}
