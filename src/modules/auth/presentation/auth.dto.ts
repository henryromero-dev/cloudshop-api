import { MaxBytes } from '../../../common/presentation/max-bytes.validator.js';
import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  /** Username or email. */
  @IsString()
  @Length(1, 254)
  public username!: string;

  @IsString()
  @Length(1, 72)
  public password!: string;
}

export class RegisterDto {
  @IsString()
  @Length(3, 32)
  @Matches(/^[A-Za-z0-9._-]+$/, {
    message: 'username may only contain letters, numbers, dots, dashes and underscores',
  })
  public username!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  @MaxBytes(72)
  public password!: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  public email?: string;

  @IsOptional()
  @IsString()
  @Length(1, 80)
  public displayName?: string;

  /** Turnstile token from the browser. Required only when the bot check is enabled. */
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  public captchaToken?: string;

  /** Identifier of the picture issued by `GET /auth/captcha`. Required while the character check is on. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  public textCaptchaId?: string;

  /** What the visitor typed from that picture. */
  @IsOptional()
  @IsString()
  @MaxLength(16)
  public textCaptchaAnswer?: string;
}

export class ChangePasswordDto {
  @IsString()
  @Length(1, 72)
  public currentPassword!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  @MaxBytes(72)
  public newPassword!: string;
}

export class ForgotPasswordDto {
  @IsString()
  @Length(1, 254)
  public login!: string;
}

export class ResetPasswordDto {
  @IsString()
  @Length(1, 254)
  public login!: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'code must be six digits' })
  public code!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  @MaxBytes(72)
  public newPassword!: string;
}
