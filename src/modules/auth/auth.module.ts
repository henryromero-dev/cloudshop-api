import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import type { Env } from '../../config/env.js';
import { AuthService } from './application/auth.service.js';
import { CaptchaVerifier } from './domain/captcha-verifier.js';
import { TextCaptcha } from './domain/text-captcha.js';
import { PasswordHasher } from './domain/password-hasher.js';
import { TokenService } from './domain/token-service.js';
import { UserRepository } from './domain/user.repository.js';
import { BcryptPasswordHasher } from './infrastructure/bcrypt-password-hasher.js';
import { DrizzleUserRepository } from './infrastructure/drizzle-user.repository.js';
import { SvgTextCaptcha } from './infrastructure/svg-text-captcha.js';
import { TurnstileCaptchaVerifier } from './infrastructure/turnstile-captcha-verifier.js';
import { JwtTokenService } from './infrastructure/jwt-token-service.js';
import { AuthController } from './presentation/auth.controller.js';
import { JwtAuthGuard } from './presentation/jwt-auth.guard.js';
import { RolesGuard } from './presentation/roles.guard.js';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('JWT_SECRET', { infer: true }),
        signOptions: {
          expiresIn: config.get('JWT_EXPIRES_IN', { infer: true }) as `${number}${'s' | 'm' | 'h' | 'd'}`,
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    { provide: UserRepository, useClass: DrizzleUserRepository },
    { provide: PasswordHasher, useClass: BcryptPasswordHasher },
    { provide: TokenService, useClass: JwtTokenService },
    { provide: CaptchaVerifier, useClass: TurnstileCaptchaVerifier },
    { provide: TextCaptcha, useClass: SvgTextCaptcha },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
  exports: [UserRepository, PasswordHasher],
})
export class AuthModule {}
