import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Public } from '../../../common/auth/decorators.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { AuthService } from '../application/auth.service.js';
import { CaptchaVerifier } from '../domain/captcha-verifier.js';
import { LoginDto, RegisterDto } from './auth.dto.js';

const AUTH_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly captcha: CaptchaVerifier,
  ) {}

  /** What the sign-up page needs: the public key of the bot check, or `null` when there is none. */
  @Public()
  @Get('config')
  public config() {
    return { captchaSiteKey: this.captcha.siteKey };
  }

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('register')
  public register(@Body() body: RegisterDto, @Req() request: Request) {
    const { captchaToken, ...account } = body;
    return this.auth.register(account, { token: captchaToken, remoteIp: request.ip });
  }

  @Public()
  @Throttle(AUTH_THROTTLE)
  @HttpCode(HttpStatus.OK)
  @Post('login')
  public login(@Body() body: LoginDto) {
    return this.auth.login(body.username, body.password);
  }

  @ApiBearerAuth()
  @Get('me')
  public me(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.getProfile(user.id);
  }
}
