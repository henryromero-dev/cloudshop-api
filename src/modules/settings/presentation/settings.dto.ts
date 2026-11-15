import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { VENEZUELA_BANK_CODES, VENEZUELA_MOBILE_PHONE } from '../../../common/domain/venezuela.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const blank = (value: unknown) => value === null || value === '';

export class SaveSettingsDto {
  /** Email that receives a notice for each new purchase. `null` or blank turns the notification off. */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @ValidateIf(
    (dto: SaveSettingsDto) =>
      dto.orderNotificationEmail !== null &&
      dto.orderNotificationEmail !== '',
  )
  @IsString()
  @IsEmail()
  @MaxLength(254)
  public orderNotificationEmail!: string | null;
}

export class SavePagoMovilAccountDto {
  @Transform(trim)
  @ValidateIf((dto: SavePagoMovilAccountDto) => !blank(dto.bankCode))
  @IsIn(VENEZUELA_BANK_CODES)
  public bankCode!: string | null;

  @Transform(trim)
  @ValidateIf((dto: SavePagoMovilAccountDto) => !blank(dto.phone))
  @Matches(VENEZUELA_MOBILE_PHONE, { message: 'phone must be a Venezuelan mobile number like 04141234567' })
  public phone!: string | null;

  @Transform(trim)
  @ValidateIf((dto: SavePagoMovilAccountDto) => !blank(dto.document))
  @Matches(/^[VEJGPvejgp]?-?\d{5,10}$/, { message: 'document must be a cédula or RIF like V12345678' })
  public document!: string | null;
}
