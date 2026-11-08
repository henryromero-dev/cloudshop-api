import { Transform } from 'class-transformer';
import { IsString, IsUrl, MaxLength, ValidateIf } from 'class-validator';
import type { SocialLinks } from '../../settings/domain/settings.js';

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Only a full web address is accepted (no `javascript:` or bare handles), and it is shown as a link on the storefront. */
const WEB_ADDRESS = { protocols: ['http', 'https'], require_protocol: true };
const isSet = (value: unknown) => value !== null && value !== '';

/** Each field is a profile address, or `null`/blank to leave that network out of the footer. */
export class SaveSocialLinksDto implements SocialLinks {
  @Transform(trimmed)
  @ValidateIf((dto: SaveSocialLinksDto) => isSet(dto.instagram))
  @IsString()
  @MaxLength(300)
  @IsUrl(WEB_ADDRESS)
  public instagram!: string | null;

  @Transform(trimmed)
  @ValidateIf((dto: SaveSocialLinksDto) => isSet(dto.tiktok))
  @IsString()
  @MaxLength(300)
  @IsUrl(WEB_ADDRESS)
  public tiktok!: string | null;

  @Transform(trimmed)
  @ValidateIf((dto: SaveSocialLinksDto) => isSet(dto.facebook))
  @IsString()
  @MaxLength(300)
  @IsUrl(WEB_ADDRESS)
  public facebook!: string | null;

  @Transform(trimmed)
  @ValidateIf((dto: SaveSocialLinksDto) => isSet(dto.pinterest))
  @IsString()
  @MaxLength(300)
  @IsUrl(WEB_ADDRESS)
  public pinterest!: string | null;
}
