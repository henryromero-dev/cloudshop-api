import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Public } from '../../../common/auth/decorators.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { AuthService } from '../application/auth.service.js';
import { CaptchaVerifier } from '../domain/captcha-verifier.js';
import { TextCaptcha } from '../domain/text-captcha.js';
import { PasswordResetService } from '../application/password-reset.service.js';
import { ChangePasswordDto, ForgotPasswordDto, LoginDto, RegisterDto, ResetPasswordDto } from './auth.dto.js';

const AUTH_THROTTLE = { default: { limit: 10, ttl: 60_000 } };
/** Stricter: this route lets someone with a stolen session guess the current password. */
const PASSWORD_THROTTLE = { default: { limit: 5, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly passwordReset: PasswordResetService,
    private readonly captcha: CaptchaVerifier,
    private readonly textCaptcha: TextCaptcha,
  ) {}

  /** What the sign-up page needs: the public key of the bot check, or `null` when there is none. */
  @Public()
  @Get('config')
  public config() {
    return { captchaSiteKey: this.captcha.siteKey, textCaptcha: this.textCaptcha.enabled, passwordReset: this.passwordReset.available };
  }

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Get('captcha')
  public newTextCaptcha() {
    return this.textCaptcha.issue();
  }

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('register')
  public register(@Body() body: RegisterDto, @Req() request: Request) {
    const { captchaToken, textCaptchaId, textCaptchaAnswer, ...account } = body;
    return this.auth.register(account, {
      token: captchaToken,
      remoteIp: request.ip,
      textId: textCaptchaId,
      textAnswer: textCaptchaAnswer,
    });
  }

  @Public()
  @Throttle(AUTH_THROTTLE)
  @HttpCode(HttpStatus.OK)
  @Post('login')
  public login(@Body() body: LoginDto) {
    return this.auth.login(body.username, body.password);
  }

  /**
   * Asks for a code to choose a new password, sent to the email of the account. It always answers the same, whether
   * the account exists or not.
   */
  @Public()
  @Throttle(PASSWORD_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('forgot-password')
  public async forgotPassword(@Body() body: ForgotPasswordDto) {
    await this.passwordReset.request(body.login);
  }

  /** Chooses the new password with the code that was sent. */
  @Public()
  @Throttle(PASSWORD_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('reset-password')
  public resetPassword(@Body() body: ResetPasswordDto) {
    return this.passwordReset.reset(body.login, body.code, body.newPassword);
  }

  @ApiBearerAuth()
  @Throttle(PASSWORD_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('change-password')
  public changePassword(@Body() body: ChangePasswordDto, @CurrentUser() user: AuthenticatedUser) {
    return this.auth.changePassword(user.id, body.currentPassword, body.newPassword);
  }

  @ApiBearerAuth()
  @Get('me')
  public me(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.getProfile(user.id);
  }
}
