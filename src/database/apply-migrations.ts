import { resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

/**
 * Applies every pending SQL migration from `./drizzle`. Safe to run repeatedly.
 */
export async function applyMigrations(connectionString: string): Promise<void> {
  const pool = new pg.Pool({ connectionString, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: resolve(process.cwd(), 'drizzle') });
  } finally {
    await pool.end();
  }
}
