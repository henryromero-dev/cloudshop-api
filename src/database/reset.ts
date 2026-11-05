import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import pg from 'pg';
import { validateEnv } from '../config/env.js';
import { applyMigrations } from './apply-migrations.js';
import { seedDatabase } from './seed/seed-database.js';

loadEnv({ path: [`.env.${process.env.NODE_ENV ?? 'development'}`, '.env'] });
const env = validateEnv(process.env);

if (env.NODE_ENV === 'production') {
  throw new Error('db:reset destroys all data and is disabled when NODE_ENV=production');
}

const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 1 });
try {
  await pool.query('drop schema if exists drizzle cascade');
  await pool.query('drop schema if exists public cascade');
  await pool.query('create schema public');
} finally {
  await pool.end();
}

const storage = resolve(process.cwd(), env.STORAGE_DIR);
await rm(resolve(storage, 'images'), { recursive: true, force: true });
await rm(resolve(storage, 'invoices'), { recursive: true, force: true });

await applyMigrations(env.DATABASE_URL);
await seedDatabase(env.DATABASE_URL, {
  adminUsername: env.ADMIN_USERNAME,
  adminPassword: env.ADMIN_PASSWORD,
  adminEmail: env.ADMIN_EMAIL,
  storageDir: env.STORAGE_DIR,
});
console.log('Database and storage rebuilt');
