import { Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { Database } from '../../../database/database.service.js';
import { users } from '../../../database/schema.js';
import { NewUser, User } from '../domain/user.js';
import { UserRepository } from '../domain/user.repository.js';

type UserRow = typeof users.$inferSelect;

const toDomain = (row: UserRow): User => ({
  id: row.id,
  username: row.username,
  email: row.email,
  displayName: row.displayName,
  passwordHash: row.passwordHash,
  role: row.role,
  createdAt: row.createdAt,
});

@Injectable()
export class DrizzleUserRepository extends UserRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async findById(id: string): Promise<User | null> {
    const [row] = await this.database.client.select().from(users).where(eq(users.id, id)).limit(1);
    return row ? toDomain(row) : null;
  }

  public async findByLogin(login: string): Promise<User | null> {
    const [row] = await this.database.client
      .select()
      .from(users)
      .where(sql`lower(${users.username}) = lower(${login}) or lower(${users.email}) = lower(${login})`)
      .limit(1);
    return row ? toDomain(row) : null;
  }

  public async existsByUsername(username: string): Promise<boolean> {
    const [row] = await this.database.client
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.username}) = lower(${username})`)
      .limit(1);
    return Boolean(row);
  }

  public async existsByEmail(email: string): Promise<boolean> {
    const [row] = await this.database.client
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = lower(${email})`)
      .limit(1);
    return Boolean(row);
  }

  public async create(user: NewUser): Promise<User> {
    const [row] = await this.database.client.insert(users).values(user).returning();
    return toDomain(row);
  }

  public async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.database.client.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, id));
  }
}
