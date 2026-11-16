import { beforeEach, describe, expect, it } from 'vitest';
import { AuthenticatedUser, UserRole } from '../../../common/auth/roles.js';
import { BusinessRuleError, CaptchaUnavailableError, ConflictError, EntityNotFoundError, InvalidCredentialsError } from '../../../common/errors/domain.errors.js';
import { CaptchaVerifier } from '../domain/captcha-verifier.js';
import { TextCaptcha, TextChallenge } from '../domain/text-captcha.js';
import { PasswordHasher } from '../domain/password-hasher.js';
import { TokenService } from '../domain/token-service.js';
import { NewUser, User } from '../domain/user.js';
import { UserRepository } from '../domain/user.repository.js';
import { AuthService } from './auth.service.js';

class InMemoryUsers extends UserRepository {
  public readonly items: User[] = [];

  public async findById(id: string) {
    return this.items.find((user) => user.id === id) ?? null;
  }
  public async findByLogin(login: string) {
    const value = login.toLowerCase();
    return this.items.find((user) => user.username.toLowerCase() === value || user.email?.toLowerCase() === value) ?? null;
  }
  public async existsByUsername(username: string) {
    return this.items.some((user) => user.username.toLowerCase() === username.toLowerCase());
  }
  public async existsByEmail(email: string) {
    return this.items.some((user) => user.email?.toLowerCase() === email.toLowerCase());
  }
  public async updatePasswordHash(id: string, passwordHash: string) {
    const user = this.items.find((item) => item.id === id);
    if (user) {
      user.passwordHash = passwordHash;
    }
  }
  public async create(user: NewUser) {
    const created: User = { ...user, id: `u-${this.items.length + 1}`, createdAt: new Date() };
    this.items.push(created);
    return created;
  }
}

class ReversingHasher extends PasswordHasher {
  public async hash(plain: string) {
    return `hashed:${plain}`;
  }
  public async verify(plain: string, hash: string) {
    return hash === `hashed:${plain}`;
  }
}

class PlainTokens extends TokenService {
  public async sign(claims: AuthenticatedUser) {
    return `token:${claims.id}:${claims.role}`;
  }
  public async verify(token: string) {
    const [, id, role] = token.split(':');
    return id ? { id, username: id, role: role as UserRole } : null;
  }
}

class ScriptedCaptcha extends CaptchaVerifier {
  public enabled = false;
  public readonly siteKey = 'site-key';
  public accepted = new Set<string>();
  public unavailable = false;
  public seen: { token: string; remoteIp?: string }[] = [];

  public async verify(token: string, remoteIp?: string) {
    this.seen.push({ token, remoteIp });
    if (this.unavailable) throw new CaptchaUnavailableError();
    return this.accepted.has(token);
  }
}

class ScriptedTextCaptcha extends TextCaptcha {
  public enabled = false;
  public seen: { id: string; answer: string }[] = [];

  public issue(): TextChallenge {
    return { id: 'c1', image: 'data:' };
  }
  public verify(id: string, answer: string) {
    this.seen.push({ id, answer });
    return id === 'c1' && answer === 'ABC12';
  }
}

describe('AuthService', () => {
  let users: InMemoryUsers;
  let service: AuthService;
  let captcha: ScriptedCaptcha;
  let textCaptcha: ScriptedTextCaptcha;

  beforeEach(() => {
    users = new InMemoryUsers();
    captcha = new ScriptedCaptcha();
    textCaptcha = new ScriptedTextCaptcha();
    service = new AuthService(users, new ReversingHasher(), new PlainTokens(), captcha, textCaptcha);
  });

  it('registers a customer, never an admin, and never exposes the hash', async () => {
    const session = await service.register({ username: ' maria ', password: 'secret-pass-1', email: 'MARIA@example.com' });

    expect(session.user).toEqual({ id: 'u-1', username: 'maria', displayName: 'maria', email: 'MARIA@example.com', role: 'customer' });
    expect(session.accessToken).toBe('token:u-1:customer');
    expect(JSON.stringify(session)).not.toContain('hashed');
    expect(users.items[0].passwordHash).toBe('hashed:secret-pass-1');
  });

  describe('changing the password', () => {
    beforeEach(async () => {
      await service.register({ username: 'maria', password: 'secret-pass-1' });
    });

    it('stores a hash of the new one, and then only the new one opens the account', async () => {
      await service.changePassword('u-1', 'secret-pass-1', 'brand-new-pass');

      expect(users.items[0].passwordHash).toBe('hashed:brand-new-pass');
      await expect(service.login('maria', 'secret-pass-1')).rejects.toBeInstanceOf(InvalidCredentialsError);
      await expect(service.login('maria', 'brand-new-pass')).resolves.toMatchObject({ user: { username: 'maria' } });
    });

    it('asks for the current one, and refuses a wrong one without changing anything', async () => {
      await expect(service.changePassword('u-1', 'not-the-one', 'brand-new-pass')).rejects.toMatchObject({ code: 'current_password_incorrect' });

      expect(users.items[0].passwordHash).toBe('hashed:secret-pass-1');
    });

    it('is a business error and not invalid credentials, which would sign the customer out', async () => {
      const failure = await service.changePassword('u-1', 'not-the-one', 'brand-new-pass').catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(BusinessRuleError);
      expect(failure).not.toBeInstanceOf(InvalidCredentialsError);
    });

    it('refuses a new password that is the same as the current one', async () => {
      await expect(service.changePassword('u-1', 'secret-pass-1', 'secret-pass-1')).rejects.toMatchObject({ code: 'password_unchanged' });
    });

    it('knows nothing of a user that does not exist', async () => {
      await expect(service.changePassword('u-9', 'secret-pass-1', 'brand-new-pass')).rejects.toBeInstanceOf(EntityNotFoundError);
    });
  });

  it('refuses a taken username or email regardless of case', async () => {
    await service.register({ username: 'maria', password: 'secret-pass-1', email: 'm@example.com' });

    await expect(service.register({ username: 'MARIA', password: 'secret-pass-1' })).rejects.toMatchObject({ code: 'username_taken' });
    await expect(service.register({ username: 'other', password: 'secret-pass-1', email: 'M@EXAMPLE.COM' })).rejects.toBeInstanceOf(ConflictError);
  });

  describe('typed-characters check', () => {
    beforeEach(() => {
      textCaptcha.enabled = true;
    });

    it('creates the account when the characters match', async () => {
      await service.register({ username: 'maria', password: 'secret-pass-1' }, { textId: 'c1', textAnswer: 'ABC12' });
      expect(users.items).toHaveLength(1);
    });

    it('asks for the characters when they are missing, and refuses wrong ones, creating nothing', async () => {
      await expect(service.register({ username: 'maria', password: 'secret-pass-1' })).rejects.toMatchObject({ code: 'text_captcha_required' });
      await expect(
        service.register({ username: 'maria', password: 'secret-pass-1' }, { textId: 'c1', textAnswer: 'nope' }),
      ).rejects.toMatchObject({ code: 'text_captcha_failed' });
      expect(users.items).toHaveLength(0);
    });

    describe('next to Turnstile', () => {
      beforeEach(() => {
        captcha.enabled = true;
        captcha.accepted.add('good');
      });

      it('needs no characters while Turnstile vouches for the visitor', async () => {
        await service.register({ username: 'maria', password: 'secret-pass-1' }, { token: 'good' });
        expect(textCaptcha.seen).toHaveLength(0);
      });

      it('falls back to the characters when no token arrives (blocked script) or Turnstile refuses it', async () => {
        await expect(service.register({ username: 'maria', password: 'secret-pass-1' })).rejects.toMatchObject({ code: 'text_captcha_required' });
        await expect(service.register({ username: 'maria', password: 'secret-pass-1' }, { token: 'bad' })).rejects.toMatchObject({
          code: 'text_captcha_required',
        });

        await service.register({ username: 'maria', password: 'secret-pass-1' }, { textId: 'c1', textAnswer: 'ABC12' });
        expect(users.items).toHaveLength(1);
      });

      it('falls back to the characters when Turnstile cannot be reached', async () => {
        captcha.unavailable = true;
        await expect(service.register({ username: 'maria', password: 'secret-pass-1' }, { token: 'good' })).rejects.toMatchObject({
          code: 'text_captcha_required',
        });

        await service.register({ username: 'maria', password: 'secret-pass-1' }, { token: 'good', textId: 'c1', textAnswer: 'ABC12' });
        expect(users.items).toHaveLength(1);
      });

      it('still reports an outage when there is no fallback', async () => {
        textCaptcha.enabled = false;
        captcha.unavailable = true;
        await expect(service.register({ username: 'maria', password: 'secret-pass-1' }, { token: 'good' })).rejects.toBeInstanceOf(
          CaptchaUnavailableError,
        );
      });
    });

    it('is skipped entirely when switched off', async () => {
      textCaptcha.enabled = false;
      await service.register({ username: 'maria', password: 'secret-pass-1' });
      expect(textCaptcha.seen).toHaveLength(0);
    });
  });

  describe('bot check', () => {
    beforeEach(() => {
      captcha.enabled = true;
      captcha.accepted.add('good');
    });

    it('creates the account when the provider accepts the token, passing along the client address', async () => {
      const session = await service.register({ username: 'maria', password: 'secret-pass-1' }, { token: 'good', remoteIp: '1.2.3.4' });

      expect(session.user.username).toBe('maria');
      expect(captcha.seen).toEqual([{ token: 'good', remoteIp: '1.2.3.4' }]);
    });

    it('refuses a missing or rejected token without creating anything', async () => {
      await expect(service.register({ username: 'maria', password: 'secret-pass-1' })).rejects.toMatchObject({ code: 'captcha_failed' });
      await expect(service.register({ username: 'maria', password: 'secret-pass-1' }, { token: 'bad' })).rejects.toMatchObject({ code: 'captcha_failed' });
      expect(users.items).toHaveLength(0);
    });

    it('checks the token before revealing that a username is taken', async () => {
      await service.register({ username: 'maria', password: 'secret-pass-1' }, { token: 'good' });

      await expect(service.register({ username: 'maria', password: 'secret-pass-1' }, { token: 'bad' })).rejects.toMatchObject({
        code: 'captcha_failed',
      });
    });

    it('is skipped entirely when no provider is configured', async () => {
      captcha.enabled = false;

      await service.register({ username: 'maria', password: 'secret-pass-1' });
      expect(captcha.seen).toHaveLength(0);
    });
  });

  it('logs in by username or by email', async () => {
    await service.register({ username: 'maria', password: 'secret-pass-1', email: 'm@example.com' });

    expect((await service.login('Maria', 'secret-pass-1')).user.username).toBe('maria');
    expect((await service.login('M@Example.com', 'secret-pass-1')).user.username).toBe('maria');
  });

  it('gives the same error for a wrong password and an unknown user', async () => {
    await service.register({ username: 'maria', password: 'secret-pass-1' });

    await expect(service.login('maria', 'wrong')).rejects.toBeInstanceOf(InvalidCredentialsError);
    await expect(service.login('ghost', 'whatever')).rejects.toBeInstanceOf(InvalidCredentialsError);
  });

  it('returns the current user or fails when it no longer exists', async () => {
    const { user } = await service.register({ username: 'maria', password: 'secret-pass-1' });

    expect((await service.getProfile(user.id)).username).toBe('maria');
    await expect(service.getProfile('missing')).rejects.toBeInstanceOf(EntityNotFoundError);
  });
});
