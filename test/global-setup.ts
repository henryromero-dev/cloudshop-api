import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import pg from 'pg';
import { validateEnv } from '../src/config/env.js';
import { applyMigrations } from '../src/database/apply-migrations.js';
import { seedDatabase } from '../src/database/seed/seed-database.js';

/**
 * Rebuilds the test database from scratch (schema, migrations, seed) once per e2e run,
 * so every run starts from the same known state.
 */
export default async function setup(): Promise<void> {
  loadEnv({ path: ['.env.test'], override: true });
  const env = validateEnv(process.env);

  if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) {
    throw new Error(`Refusing to reset a database that is not a test database: ${env.DATABASE_URL}`);
  }

  const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 1 });
  try {
    await pool.query('drop schema if exists drizzle cascade');
    await pool.query('drop schema if exists public cascade');
    await pool.query('create schema public');
  } finally {
    await pool.end();
  }

  await rm(resolve(process.cwd(), env.STORAGE_DIR), { recursive: true, force: true });
  await applyMigrations(env.DATABASE_URL);

  await seedDatabase(env.DATABASE_URL, {
    adminUsername: env.ADMIN_USERNAME,
    adminPassword: env.ADMIN_PASSWORD,
    adminEmail: env.ADMIN_EMAIL,
    storageDir: env.STORAGE_DIR,
  });
}
