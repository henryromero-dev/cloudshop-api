import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

/** How long a code can be used after it was sent. */
export const RESET_CODE_TTL_MS = 15 * 60 * 1000;
/** Wrong tries a code allows before it is dead: a six-digit code could otherwise be guessed. */
export const RESET_MAX_ATTEMPTS = 5;
/** A new code is not sent to the same account sooner than this. */
export const RESET_RESEND_COOLDOWN_MS = 60 * 1000;
export const RESET_CODE_LENGTH = 6;

/** Where the secret that signs the stored codes comes from (a plain value, so a token and not a class). */
export const RESET_CODE_SECRET = Symbol('RESET_CODE_SECRET');

export interface PasswordReset {
  id: string;
  userId: string;
  codeHash: string;
  expiresAt: Date;
  /** Wrong codes already tried against this one. */
  attempts: number;
  usedAt: Date | null;
  createdAt: Date;
}

export interface NewPasswordReset {
  userId: string;
  codeHash: string;
  expiresAt: Date;
}

/** Six digits, from the system's random source. */
export function newResetCode(): string {
  return String(randomInt(0, 10 ** RESET_CODE_LENGTH)).padStart(RESET_CODE_LENGTH, '0');
}

/**
 * What is stored instead of the code: a keyed hash, so a copy of the table does not give the codes of the resets that
 * are still open. The key is a secret of the server, which is why a plain hash of six digits is not enough.
 */
export function hashResetCode(code: string, secret: string): string {
  return createHmac('sha256', secret).update(code).digest('hex');
}

export function resetCodeMatches(code: string, storedHash: string, secret: string): boolean {
  const given = Buffer.from(hashResetCode(code, secret));
  const stored = Buffer.from(storedHash);
  return given.length === stored.length && timingSafeEqual(given, stored);
}

export abstract class PasswordResetRepository {
  /** Starts a reset; the ones the user had open stop being usable (see `invalidateAll`, which the service calls first). */
  public abstract create(reset: NewPasswordReset): Promise<PasswordReset>;
  /** The latest reset of the user that was not used and has not expired. */
  public abstract findOpen(userId: string, now: Date): Promise<PasswordReset | null>;
  public abstract recordFailedAttempt(id: string): Promise<void>;
  /** Closes every reset of the user that was still open. */
  public abstract invalidateAll(userId: string, now: Date): Promise<void>;
  /** When the last code was made for the user, used or not. */
  public abstract lastCreatedAt(userId: string): Promise<Date | null>;
}
