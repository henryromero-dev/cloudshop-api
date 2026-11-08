import { Transform } from 'class-transformer';
import { IsEmail, IsString, MaxLength, ValidateIf } from 'class-validator';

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
