import { Transform } from 'class-transformer';
import { isEmail, IsIn, IsString, Matches, MaxLength, Validate, ValidateIf, ValidatorConstraint, ValidatorConstraintInterface } from 'class-validator';
import { MAX_NOTIFICATION_EMAILS, parseEmailList } from '../domain/settings.js';
import { VENEZUELA_BANK_CODES, VENEZUELA_MOBILE_PHONE } from '../../../common/domain/venezuela.js';

@ValidatorConstraint({ name: 'emailList' })
class EmailListConstraint implements ValidatorConstraintInterface {
  public validate(value: unknown): boolean {
    const emails = parseEmailList(typeof value === 'string' ? value : '');
    return emails.length <= MAX_NOTIFICATION_EMAILS && emails.every((email) => isEmail(email));
  }

  public defaultMessage(): string {
    return `orderNotificationEmail must be up to ${MAX_NOTIFICATION_EMAILS} valid emails separated by commas`;
  }
}

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const blank = (value: unknown) => value === null || value === '';

export class SaveSettingsDto {
  /** Emails, separated by commas, that receive a notice for each new purchase. `null` or blank turns it off. */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @ValidateIf(
    (dto: SaveSettingsDto) =>
      dto.orderNotificationEmail !== null &&
      dto.orderNotificationEmail !== '',
  )
  @IsString()
  @Validate(EmailListConstraint)
  @MaxLength(1000)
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
