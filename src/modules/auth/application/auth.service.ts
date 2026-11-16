import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { UserRole } from '../../../common/auth/roles.js';
import {
  BusinessRuleError,
  ConflictError,
  EntityNotFoundError,
  InvalidCredentialsError,
} from '../../../common/errors/domain.errors.js';
import { CaptchaVerifier } from '../domain/captcha-verifier.js';
import { TextCaptcha } from '../domain/text-captcha.js';
import { PasswordHasher } from '../domain/password-hasher.js';
import { TokenService } from '../domain/token-service.js';
import { Session, User, UserView, toUserView } from '../domain/user.js';
import { UserRepository } from '../domain/user.repository.js';

/** What the browser sends to prove it is not a bot, plus the address it connects from. */
export interface CaptchaProof {
  token?: string;
  remoteIp?: string;
  textId?: string;
  textAnswer?: string;
}

export interface RegisterCommand {
  username: string;
  password: string;
  email?: string;
  displayName?: string;
}

@Injectable()
export class AuthService {
  /**
   * Real hash verified when the login does not exist, so response time does not reveal which usernames are registered.
   */
  private readonly decoyHash: Promise<string>;

  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly captcha: CaptchaVerifier,
    private readonly textCaptcha: TextCaptcha,
  ) {
    this.decoyHash = this.hasher.hash(randomUUID());
  }

  public async register(command: RegisterCommand, proof: CaptchaProof = {}): Promise<Session> {
    await this.requireHuman(proof);
    const username = command.username.trim();
    const email = command.email?.trim() || null;

    if (await this.users.existsByUsername(username)) {
      throw new ConflictError('That username is already taken', 'username_taken');
    }
    if (email && (await this.users.existsByEmail(email))) {
      throw new ConflictError('That email is already registered', 'email_taken');
    }

    const user = await this.users.create({
      username,
      email,
      displayName: command.displayName?.trim() || username,
      passwordHash: await this.hasher.hash(command.password),
      role: UserRole.Customer,
    });
    return this.openSession(user);
  }

  public async login(login: string, password: string): Promise<Session> {
    const user = await this.users.findByLogin(login.trim());
    const valid = await this.hasher.verify(password, user?.passwordHash ?? (await this.decoyHash));
    if (!user || !valid) {
      throw new InvalidCredentialsError();
    }
    return this.openSession(user);
  }

  /**
   * Changes the password of a signed-in user, who has to prove they know the current one: a session left open on a
   * shared device must not be enough to take the account over. A wrong current password is a business error (422)
   * and not "invalid credentials" (401), which the storefront takes as an expired session and signs the user out.
   */
  public async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new EntityNotFoundError('User', userId);
    }
    if (!(await this.hasher.verify(currentPassword, user.passwordHash))) {
      throw new BusinessRuleError('The current password is not correct', 'current_password_incorrect');
    }
    if (currentPassword === newPassword) {
      throw new BusinessRuleError('The new password must be different from the current one', 'password_unchanged');
    }
    await this.users.updatePasswordHash(user.id, await this.hasher.hash(newPassword));
  }

  public async getProfile(userId: string): Promise<UserView> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new EntityNotFoundError('User', userId);
    }
    return toUserView(user);
  }

  /** Runs before anything else so a bot learns nothing about which usernames or emails exist. */
  private async requireHuman(proof: CaptchaProof): Promise<void> {
    const fallback = this.textCaptcha.enabled;
    if (!this.captcha.enabled && !fallback) {
      return;
    }
    if (this.captcha.enabled && proof.token) {
      try {
        if (await this.captcha.verify(proof.token, proof.remoteIp)) {
          return;
        }
      } catch (error) {
        // Provider unreachable. With the typed characters as a fallback the visitor can still get in.
        if (!fallback) {
          throw error;
        }
      }
    }
    if (!fallback) {
      throw new BusinessRuleError('The bot check failed. Please try again.', 'captcha_failed');
    }
    // Turnstile could not vouch for the visitor (not configured, blocked, down or refused): the characters must.
    if (!proof.textId || !proof.textAnswer) {
      throw new BusinessRuleError('Type the characters shown in the image.', 'text_captcha_required');
    }
    if (!this.textCaptcha.verify(proof.textId, proof.textAnswer)) {
      throw new BusinessRuleError('The characters do not match. Please try again.', 'text_captcha_failed');
    }
  }

  private async openSession(user: User): Promise<Session> {
    const accessToken = await this.tokens.sign({
      id: user.id,
      username: user.username,
      role: user.role,
    });
    return { accessToken, user: toUserView(user) };
  }
}
