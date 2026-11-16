import { Inject, Injectable, Logger } from '@nestjs/common';
import { BusinessRuleError } from '../../../common/errors/domain.errors.js';
import { Mailer } from '../../mail/domain/mailer.js';
import { STORE_NAME } from '../../../common/domain/store.js';
import { PasswordHasher } from '../domain/password-hasher.js';
import {
  RESET_CODE_SECRET,
  RESET_CODE_TTL_MS,
  RESET_MAX_ATTEMPTS,
  RESET_RESEND_COOLDOWN_MS,
  PasswordResetRepository,
  hashResetCode,
  newResetCode,
  resetCodeMatches,
} from '../domain/password-reset.js';
import { buildPasswordResetEmail } from '../domain/password-reset-email.js';
import { UserRepository } from '../domain/user.repository.js';

/**
 * Recovering the password with a code sent to the email of the account. Nothing here tells an outsider whether an
 * account exists: asking for a code always looks the same, and every reason a code is refused (no such account, no open
 * code, expired, used up, wrong) gives the same answer.
 */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly users: UserRepository,
    private readonly resets: PasswordResetRepository,
    private readonly hasher: PasswordHasher,
    private readonly mailer: Mailer,
    @Inject(RESET_CODE_SECRET) private readonly secret: string,
  ) {}

  /** Whether codes can be sent at all: without an email provider the option is not offered. */
  public get available(): boolean {
    return this.mailer.enabled;
  }

  /**
   * Sends a code to the account that has that username or email, if there is one with an email and a code was not
   * sent a moment ago. Says nothing either way, and never fails the caller: a mail problem is only logged.
   */
  public async request(login: string, now: Date = new Date()): Promise<void> {
    try {
      if (!this.mailer.enabled) {
        return;
      }
      const user = await this.users.findByLogin(login.trim());
      if (!user?.email) {
        return;
      }
      const last = await this.resets.lastCreatedAt(user.id);
      if (last && now.getTime() - last.getTime() < RESET_RESEND_COOLDOWN_MS) {
        return;
      }
      const code = newResetCode();
      await this.resets.invalidateAll(user.id, now);
      await this.resets.create({
        userId: user.id,
        codeHash: hashResetCode(code, this.secret),
        expiresAt: new Date(now.getTime() + RESET_CODE_TTL_MS),
      });
      await this.mailer.send({
        to: [user.email],
        ...buildPasswordResetEmail({ code, minutes: RESET_CODE_TTL_MS / 60_000, storeName: STORE_NAME }),
      });
    } catch (error) {
      this.logger.error(`Could not send a password reset code: ${String(error)}`);
    }
  }

  /** Sets the new password when the code is the one that was sent. A wrong try spends one of the few the code has. */
  public async reset(login: string, code: string, newPassword: string, now: Date = new Date()): Promise<void> {
    const user = await this.users.findByLogin(login.trim());
    const open = user ? await this.resets.findOpen(user.id, now) : null;
    if (!user || !open || open.attempts >= RESET_MAX_ATTEMPTS) {
      throw invalidCode();
    }
    if (!resetCodeMatches(code, open.codeHash, this.secret)) {
      await this.resets.recordFailedAttempt(open.id);
      throw invalidCode();
    }
    await this.users.updatePasswordHash(user.id, await this.hasher.hash(newPassword));
    await this.resets.invalidateAll(user.id, now);
  }
}

const invalidCode = () => new BusinessRuleError('The code is not valid, or it has expired', 'invalid_reset_code');
