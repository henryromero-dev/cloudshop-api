import { Transform } from 'class-transformer';
import { IsIn, IsString, MaxLength } from 'class-validator';
import { CONTENT_KEYS, CONTENT_LANGUAGES, MAX_CONTENT_LENGTH } from '../domain/content.js';
import type { ContentKey, ContentLanguage } from '../domain/content.js';

export class SaveContentDto {
  @IsIn(CONTENT_KEYS) public key!: ContentKey;
  @IsIn(CONTENT_LANGUAGES) public lang!: ContentLanguage;

  /** Blank restores the default text. */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(MAX_CONTENT_LENGTH)
  public value!: string;
}
