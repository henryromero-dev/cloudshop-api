import { Injectable } from '@nestjs/common';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { Database } from '../../../database/database.service.js';
import { passwordResets } from '../../../database/schema.js';
import { NewPasswordReset, PasswordReset, PasswordResetRepository } from '../domain/password-reset.js';

@Injectable()
export class DrizzlePasswordResetRepository extends PasswordResetRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async create(reset: NewPasswordReset): Promise<PasswordReset> {
    const [row] = await this.database.client.insert(passwordResets).values(reset).returning();
    return row;
  }

  public async findOpen(userId: string, now: Date): Promise<PasswordReset | null> {
    const [row] = await this.database.client
      .select()
      .from(passwordResets)
      .where(and(eq(passwordResets.userId, userId), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, now)))
      .orderBy(desc(passwordResets.createdAt))
      .limit(1);
    return row ?? null;
  }

  public async recordFailedAttempt(id: string): Promise<void> {
    await this.database.client
      .update(passwordResets)
      .set({ attempts: sql`${passwordResets.attempts} + 1` })
      .where(eq(passwordResets.id, id));
  }

  public async invalidateAll(userId: string, now: Date): Promise<void> {
    await this.database.client
      .update(passwordResets)
      .set({ usedAt: now })
      .where(and(eq(passwordResets.userId, userId), isNull(passwordResets.usedAt)));
  }

  public async lastCreatedAt(userId: string): Promise<Date | null> {
    const [row] = await this.database.client
      .select({ createdAt: passwordResets.createdAt })
      .from(passwordResets)
      .where(eq(passwordResets.userId, userId))
      .orderBy(desc(passwordResets.createdAt))
      .limit(1);
    return row?.createdAt ?? null;
  }
}
