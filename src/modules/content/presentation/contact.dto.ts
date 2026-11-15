import { Transform } from 'class-transformer';
import { IsEmail, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import type { ContactInfo } from '../../settings/domain/settings.js';

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const isSet = (value: unknown) => value !== null && value !== '';

/** Digits with an optional leading `+`, and the usual separators; shown as a `tel:` link on the storefront. */
const PHONE = /^\+?[\d\s().-]{6,24}$/;

/** Each field is a contact detail, or `null`/blank to leave it out of the footer. */
export class SaveContactDto implements ContactInfo {
  @Transform(trimmed)
  @ValidateIf((dto: SaveContactDto) => isSet(dto.email))
  @IsString()
  @MaxLength(254)
  @IsEmail()
  public email!: string | null;

  @Transform(trimmed)
  @ValidateIf((dto: SaveContactDto) => isSet(dto.phone))
  @IsString()
  @Matches(PHONE)
  public phone!: string | null;
}
