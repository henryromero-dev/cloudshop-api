import { beforeEach, describe, expect, it } from 'vitest';
import { UserRole } from '../../../common/auth/roles.js';
import { MailMessage, Mailer } from '../../mail/domain/mailer.js';
import { PasswordHasher } from '../domain/password-hasher.js';
import {
  NewPasswordReset,
  PasswordReset,
  PasswordResetRepository,
  RESET_CODE_TTL_MS,
  RESET_MAX_ATTEMPTS,
  RESET_RESEND_COOLDOWN_MS,
} from '../domain/password-reset.js';
import { NewUser, User } from '../domain/user.js';
import { UserRepository } from '../domain/user.repository.js';
import { PasswordResetService } from './password-reset.service.js';

class Users extends UserRepository {
  public items: User[] = [
    { id: 'u-1', username: 'maria', email: 'maria@example.com', displayName: 'Maria', passwordHash: 'hashed:old-pass-1', role: UserRole.Customer, createdAt: new Date() },
    { id: 'u-2', username: 'noemail', email: null, displayName: 'No', passwordHash: 'hashed:x', role: UserRole.Customer, createdAt: new Date() },
  ];
  public async findById(id: string) {
    return this.items.find((user) => user.id === id) ?? null;
  }
  public async findByLogin(login: string) {
    const value = login.toLowerCase();
    return this.items.find((user) => user.username === value || user.email?.toLowerCase() === value) ?? null;
  }
  public async existsByUsername() {
    return false;
  }
  public async existsByEmail() {
    return false;
  }
  public async create(user: NewUser): Promise<User> {
    return { ...user, id: 'new', createdAt: new Date() };
  }
  public async updatePasswordHash(id: string, passwordHash: string) {
    const user = this.items.find((item) => item.id === id);
    if (user) user.passwordHash = passwordHash;
  }
}

class Resets extends PasswordResetRepository {
  public rows: PasswordReset[] = [];
  public async create(reset: NewPasswordReset) {
    const row = { ...reset, id: `r-${this.rows.length + 1}`, attempts: 0, usedAt: null, createdAt: new Date(this.now.getTime()) };
    this.rows.push(row);
    return row;
  }
  public now = new Date();
  public async findOpen(userId: string, now: Date) {
    return [...this.rows].reverse().find((row) => row.userId === userId && !row.usedAt && row.expiresAt > now) ?? null;
  }
  public async recordFailedAttempt(id: string) {
    const row = this.rows.find((item) => item.id === id);
    if (row) row.attempts += 1;
  }
  public async invalidateAll(userId: string, now: Date) {
    this.rows.filter((row) => row.userId === userId && !row.usedAt).forEach((row) => (row.usedAt = now));
  }
  public async lastCreatedAt(userId: string) {
    const mine = this.rows.filter((row) => row.userId === userId);
    return mine.length ? mine[mine.length - 1].createdAt : null;
  }
}

class Hasher extends PasswordHasher {
  public async hash(plain: string) {
    return `hashed:${plain}`;
  }
  public async verify(plain: string, hash: string) {
    return hash === `hashed:${plain}`;
  }
}

class RecordingMailer extends Mailer {
  public enabled = true;
  public sent: MailMessage[] = [];
  public failure: Error | null = null;
  public async send(message: MailMessage) {
    if (this.failure) throw this.failure;
    this.sent.push(message);
  }
}

const NOW = new Date('2026-11-15T12:00:00Z');
const later = (ms: number) => new Date(NOW.getTime() + ms);
const codeOf = (mailer: RecordingMailer, index = mailer.sent.length - 1) => /\n(\d{6})\n/.exec(mailer.sent[index].text)?.[1] ?? '';

describe('PasswordResetService', () => {
  let users: Users;
  let resets: Resets;
  let mailer: RecordingMailer;
  let service: PasswordResetService;

  beforeEach(() => {
    users = new Users();
    resets = new Resets();
    resets.now = NOW;
    mailer = new RecordingMailer();
    service = new PasswordResetService(users, resets, new Hasher(), mailer, 'test-secret');
  });

  describe('asking for a code', () => {
    it('sends six digits to the email of the account, found by email or by username', async () => {
      await service.request('MARIA@example.com', NOW);

      expect(mailer.sent).toHaveLength(1);
      expect(mailer.sent[0].to).toEqual(['maria@example.com']);
      expect(codeOf(mailer)).toMatch(/^\d{6}$/);
      expect(resets.rows[0].expiresAt).toEqual(later(RESET_CODE_TTL_MS));

      await service.request('maria', later(RESET_RESEND_COOLDOWN_MS));
      expect(mailer.sent).toHaveLength(2);
    });

    it('does not keep the code, only a hash of it', async () => {
      await service.request('maria', NOW);

      expect(resets.rows[0].codeHash).not.toContain(codeOf(mailer));
    });

    it('says nothing, and sends nothing, for an account that does not exist or has no email', async () => {
      await expect(service.request('nobody', NOW)).resolves.toBeUndefined();
      await expect(service.request('noemail', NOW)).resolves.toBeUndefined();

      expect(mailer.sent).toHaveLength(0);
      expect(resets.rows).toHaveLength(0);
    });

    it('does nothing without an email provider', async () => {
      mailer.enabled = false;

      await service.request('maria', NOW);

      expect(mailer.sent).toHaveLength(0);
      expect(service.available).toBe(false);
    });

    it('does not send another code within the minute, and does after it', async () => {
      await service.request('maria', NOW);
      await service.request('maria', later(RESET_RESEND_COOLDOWN_MS - 1));
      expect(mailer.sent).toHaveLength(1);

      resets.now = later(RESET_RESEND_COOLDOWN_MS);
      await service.request('maria', later(RESET_RESEND_COOLDOWN_MS));
      expect(mailer.sent).toHaveLength(2);
    });

    it('makes the previous code useless when a new one is sent', async () => {
      await service.request('maria', NOW);
      const first = codeOf(mailer);
      resets.now = later(RESET_RESEND_COOLDOWN_MS);
      await service.request('maria', later(RESET_RESEND_COOLDOWN_MS));
      const second = codeOf(mailer);

      await expect(service.reset('maria', first, 'brand-new-pass', later(RESET_RESEND_COOLDOWN_MS))).rejects.toMatchObject({ code: 'invalid_reset_code' });
      await expect(service.reset('maria', second, 'brand-new-pass', later(RESET_RESEND_COOLDOWN_MS))).resolves.toBeUndefined();
    });

    it('never fails the caller when the provider does', async () => {
      mailer.failure = new Error('provider down');

      await expect(service.request('maria', NOW)).resolves.toBeUndefined();
    });
  });

  describe('choosing the new password', () => {
    let code: string;

    beforeEach(async () => {
      await service.request('maria', NOW);
      code = codeOf(mailer);
    });

    it('sets it with the right code, and the old one stops working', async () => {
      await service.reset('maria', code, 'brand-new-pass', later(1000));

      expect(users.items[0].passwordHash).toBe('hashed:brand-new-pass');
    });

    it('can be done with the email too', async () => {
      await service.reset('maria@example.com', code, 'brand-new-pass', later(1000));

      expect(users.items[0].passwordHash).toBe('hashed:brand-new-pass');
    });

    it('uses a code once', async () => {
      await service.reset('maria', code, 'brand-new-pass', later(1000));

      await expect(service.reset('maria', code, 'another-pass-1', later(2000))).rejects.toMatchObject({ code: 'invalid_reset_code' });
      expect(users.items[0].passwordHash).toBe('hashed:brand-new-pass');
    });

    it('refuses a wrong code, changing nothing, and counts the try', async () => {
      const wrong = code === '000000' ? '000001' : '000000';

      await expect(service.reset('maria', wrong, 'brand-new-pass', later(1000))).rejects.toMatchObject({ code: 'invalid_reset_code' });

      expect(users.items[0].passwordHash).toBe('hashed:old-pass-1');
      expect(resets.rows[0].attempts).toBe(1);
    });

    it('kills the code after too many wrong tries, even for the right one', async () => {
      const wrong = code === '000000' ? '000001' : '000000';
      for (let i = 0; i < RESET_MAX_ATTEMPTS; i++) {
        await expect(service.reset('maria', wrong, 'brand-new-pass', later(1000))).rejects.toMatchObject({ code: 'invalid_reset_code' });
      }

      await expect(service.reset('maria', code, 'brand-new-pass', later(2000))).rejects.toMatchObject({ code: 'invalid_reset_code' });
      expect(users.items[0].passwordHash).toBe('hashed:old-pass-1');
    });

    it('refuses an expired code', async () => {
      await expect(service.reset('maria', code, 'brand-new-pass', later(RESET_CODE_TTL_MS))).rejects.toMatchObject({ code: 'invalid_reset_code' });
    });

    it('gives the same answer for an account that does not exist, so nothing is revealed', async () => {
      const unknown = await service.reset('nobody', code, 'brand-new-pass', later(1000)).catch((error: unknown) => error);
      const wrong = await service.reset('maria', '999999' === code ? '999998' : '999999', 'brand-new-pass', later(1000)).catch((error: unknown) => error);

      expect(unknown).toMatchObject({ code: 'invalid_reset_code', message: (wrong as Error).message });
    });
  });
});
