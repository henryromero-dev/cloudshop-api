import { IsEmail, IsISO31661Alpha2, IsString, Length, MaxLength } from 'class-validator';
import { IsStateOfCountry } from './state-of-country.validator.js';
import { CustomerDetails } from '../domain/customer-details.js';

export class CustomerDetailsDto implements CustomerDetails {
  @IsEmail() @MaxLength(254) public email!: string;
  @IsString() @Length(1, 80) public firstName!: string;
  @IsString() @Length(1, 80) public lastName!: string;
  @IsString() @Length(1, 40) public phone!: string;
  @IsString() @Length(1, 200) public address!: string;
  @IsString() @Length(1, 80) public city!: string;
  @IsString() @Length(1, 80) @IsStateOfCountry() public state!: string;
  @IsString() @Length(1, 20) public zip!: string;
  @IsISO31661Alpha2() public country!: string;
}
