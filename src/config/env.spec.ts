import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.js';

const valid = {
  DATABASE_URL: 'postgresql://u:p@localhost:5433/db',
  JWT_SECRET: 'x'.repeat(32),
};

describe('validateEnv', () => {
  it('applies defaults and coerces types', () => {
    const env = validateEnv({ ...valid, PORT: '4000', SWAGGER_ENABLED: 'false', FLAT_SHIPPING_COST: '7.5' });

    expect(env.PORT).toBe(4000);
    expect(env.SWAGGER_ENABLED).toBe(false);
    expect(env.FLAT_SHIPPING_COST).toBe(7.5);
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:4200']);
    expect(env.PAYPAL_ENV).toBe('sandbox');
  });

  it('loads the demo data by default, and a real shop can turn it off', () => {
    expect(validateEnv(valid).SEED_DEMO_DATA).toBe(true);
    expect(validateEnv({ ...valid, SEED_DEMO_DATA: 'false' }).SEED_DEMO_DATA).toBe(false);
    expect(validateEnv({ ...valid, SEED_DEMO_DATA: 'true' }).SEED_DEMO_DATA).toBe(true);
  });

  it('splits a comma-separated list of CORS origins', () => {
    expect(validateEnv({ ...valid, CORS_ORIGINS: 'https://a.test, https://b.test ,' }).CORS_ORIGINS).toEqual([
      'https://a.test',
      'https://b.test',
    ]);
  });

  it('treats empty variables as unset (so a blank PAYPAL_CLIENT_ID means "not configured")', () => {
    const env = validateEnv({ ...valid, PAYPAL_CLIENT_ID: '', PAYPAL_CLIENT_SECRET: '' });
    expect(env.PAYPAL_CLIENT_ID).toBeUndefined();
    expect(env.PAYPAL_CLIENT_SECRET).toBeUndefined();
  });

  describe('in production', () => {
    const production = { ...valid, NODE_ENV: 'production', ADMIN_PASSWORD: 'a-long-admin-password', CORS_ORIGINS: 'https://shop.test' };

    it('accepts an explicit, strong configuration and keeps Swagger off unless asked for', () => {
      expect(validateEnv(production).SWAGGER_ENABLED).toBe(false);
      expect(validateEnv({ ...production, SWAGGER_ENABLED: 'true' }).SWAGGER_ENABLED).toBe(true);
    });

    it('refuses the default or a weak admin password and a missing CORS list', () => {
      expect(() => validateEnv({ ...production, ADMIN_PASSWORD: undefined })).toThrow(/ADMIN_PASSWORD/);
      expect(() => validateEnv({ ...production, ADMIN_PASSWORD: 'admin123' })).toThrow(/ADMIN_PASSWORD/);
      expect(() => validateEnv({ ...production, ADMIN_PASSWORD: 'short-pass1' })).toThrow(/ADMIN_PASSWORD/);
      expect(() => validateEnv({ ...production, CORS_ORIGINS: undefined })).toThrow(/CORS_ORIGINS/);
    });
  });

  it('refuses to start with a weak JWT secret or a missing database url', () => {
    expect(() => validateEnv({ ...valid, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
    expect(() => validateEnv({ JWT_SECRET: valid.JWT_SECRET })).toThrow(/DATABASE_URL/);
  });
});
