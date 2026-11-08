import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CaptchaUnavailableError } from '../../../common/errors/domain.errors.js';
import type { Env } from '../../../config/env.js';
import { CaptchaVerifier } from '../domain/captcha-verifier.js';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TIMEOUT_MS = 5_000;

/** Cloudflare Turnstile. Enabled only when both its site key and secret key are configured. */
@Injectable()
export class TurnstileCaptchaVerifier extends CaptchaVerifier {
  public readonly siteKey: string | null;
  private readonly secret: string | null;

  constructor(settings: ConfigService<Env, true>) {
    super();
    const siteKey = settings.get('TURNSTILE_SITE_KEY', { infer: true });
    const secret = settings.get('TURNSTILE_SECRET_KEY', { infer: true });
    const configured = Boolean(siteKey && secret);
    this.siteKey = configured ? (siteKey as string) : null;
    this.secret = configured ? (secret as string) : null;
  }

  public get enabled(): boolean {
    return this.secret !== null;
  }

  public async verify(token: string, remoteIp?: string): Promise<boolean> {
    if (!this.secret) {
      throw new CaptchaUnavailableError();
    }
    const body = new URLSearchParams({ secret: this.secret, response: token });
    if (remoteIp) {
      body.set('remoteip', remoteIp);
    }
    try {
      const response = await fetch(SITEVERIFY_URL, {
        method: 'POST',
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new CaptchaUnavailableError();
      }
      const result = (await response.json()) as { success?: unknown };
      return result.success === true;
    } catch (error) {
      throw error instanceof CaptchaUnavailableError ? error : new CaptchaUnavailableError();
    }
  }
}
