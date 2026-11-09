import { config as loadEnv } from 'dotenv';
import { validateEnv } from '../../config/env.js';
import { seedDatabase } from './seed-database.js';

loadEnv({ path: [`.env.${process.env.NODE_ENV ?? 'development'}`, '.env'] });

const env = validateEnv(process.env);
await seedDatabase(env.DATABASE_URL, {
  adminUsername: env.ADMIN_USERNAME,
  adminPassword: env.ADMIN_PASSWORD,
  adminEmail: env.ADMIN_EMAIL,
  storageDir: env.STORAGE_DIR,
  demoData: env.SEED_DEMO_DATA,
});
console.log(`Seed complete (admin: ${env.ADMIN_USERNAME})`);
