import { config as loadEnv } from 'dotenv';
import { applyMigrations } from './apply-migrations.js';

loadEnv({ path: [`.env.${process.env.NODE_ENV ?? 'development'}`, '.env'] });

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is not set');
}

await applyMigrations(connectionString);
console.log('Migrations applied');
