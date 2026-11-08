import { beforeEach, describe, expect, it } from 'vitest';
import { AuthenticatedUser, UserRole } from '../../../common/auth/roles.js';
import { ConflictError, EntityNotFoundError, InvalidCredentialsError } from '../../../common/errors/domain.errors.js';
import { CaptchaVerifier } from '../domain/captcha-verifier.js';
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
  public seen: { token: string; remoteIp?: string }[] = [];

  public async verify(token: string, remoteIp?: string) {
    this.seen.push({ token, remoteIp });
    return this.accepted.has(token);
  }
}

describe('AuthService', () => {
  let users: InMemoryUsers;
  let service: AuthService;
  let captcha: ScriptedCaptcha;

  beforeEach(() => {
    users = new InMemoryUsers();
    captcha = new ScriptedCaptcha();
    service = new AuthService(users, new ReversingHasher(), new PlainTokens(), captcha);
  });

  it('registers a customer, never an admin, and never exposes the hash', async () => {
    const session = await service.register({ username: ' maria ', password: 'secret-pass-1', email: 'MARIA@example.com' });

    expect(session.user).toEqual({ id: 'u-1', username: 'maria', displayName: 'maria', email: 'MARIA@example.com', role: 'customer' });
    expect(session.accessToken).toBe('token:u-1:customer');
    expect(JSON.stringify(session)).not.toContain('hashed');
    expect(users.items[0].passwordHash).toBe('hashed:secret-pass-1');
  });

  it('refuses a taken username or email regardless of case', async () => {
    await service.register({ username: 'maria', password: 'secret-pass-1', email: 'm@example.com' });

    await expect(service.register({ username: 'MARIA', password: 'secret-pass-1' })).rejects.toMatchObject({ code: 'username_taken' });
    await expect(service.register({ username: 'other', password: 'secret-pass-1', email: 'M@EXAMPLE.COM' })).rejects.toBeInstanceOf(ConflictError);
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
