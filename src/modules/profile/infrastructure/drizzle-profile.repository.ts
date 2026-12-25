import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { Database } from '../../../database/database.service.js';
import { profiles } from '../../../database/schema.js';
import { Profile, ProfileRepository } from '../domain/profile.js';

type ProfileRow = typeof profiles.$inferSelect;

const toDomain = (row: ProfileRow): Profile => ({
  email: row.email,
  firstName: row.firstName,
  lastName: row.lastName,
  phone: row.phone,
  documentId: row.documentId,
  address: row.address,
  city: row.city,
  state: row.state,
  zip: row.zip,
  country: row.country,
});

@Injectable()
export class DrizzleProfileRepository extends ProfileRepository {
  constructor(private readonly database: Database) {
    super();
  }

  public async findByUserId(userId: string): Promise<Profile | null> {
    const [row] = await this.database.client
      .select()
      .from(profiles)
      .where(eq(profiles.userId, userId))
      .limit(1);
    return row ? toDomain(row) : null;
  }

  public async save(userId: string, profile: Profile): Promise<Profile> {
    const [row] = await this.database.client
      .insert(profiles)
      .values({ userId, ...profile })
      .onConflictDoUpdate({ target: profiles.userId, set: { ...profile, updatedAt: new Date() } })
      .returning();
    return toDomain(row);
  }
}
