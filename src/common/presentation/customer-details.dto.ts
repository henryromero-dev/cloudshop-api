import { Transform } from 'class-transformer';
import { IsEmail, IsISO31661Alpha2, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { VENEZUELA_DOCUMENT } from '../domain/venezuela.js';
import { IsStateOfCountry } from './state-of-country.validator.js';
import { CustomerDetails } from '../domain/customer-details.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CustomerDetailsDto implements CustomerDetails {
  @IsEmail() @MaxLength(254) public email!: string;
  @IsString() @Length(1, 80) public firstName!: string;
  @IsString() @Length(1, 80) public lastName!: string;
  @IsString() @Length(1, 40) public phone!: string;
  @Transform(trim)
  @IsString()
  @Matches(VENEZUELA_DOCUMENT, { message: 'documentId must be a cédula like V12345678' })
  public documentId!: string;
  @IsString() @Length(1, 200) public address!: string;
  @IsOptional() @IsString() @MaxLength(80) public city: string = '';
  @IsString() @Length(1, 80) @IsStateOfCountry() public state!: string;
  @IsOptional() @IsString() @MaxLength(20) public zip: string = '';
  @IsISO31661Alpha2() public country!: string;
}
