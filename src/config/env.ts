import { z } from 'zod';

const csv = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3100),
  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('1d'),
  CORS_ORIGINS: csv.default(['http://localhost:4200']),
  BODY_LIMIT: z.string().default('1mb'),
  /** How many reverse proxies sit in front of the API (so rate limiting sees the real client IP). 0 = none. */
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
  STORAGE_DIR: z.string().min(1).default('./storage'),
  MAX_UPLOAD_MB: z.coerce.number().positive().max(50).default(5),
  SWAGGER_ENABLED: z.stringbool().default(true),
  ADMIN_USERNAME: z.string().min(3).default('admin'),
  ADMIN_PASSWORD: z.string().min(8).default('admin123'),
  ADMIN_EMAIL: z.email().default('admin@baddies.test'),
  /** Load the demo catalog, customers and orders when the seed finds an empty catalog. Turn it off for a real shop. */
  SEED_DEMO_DATA: z.stringbool().default(true),
  FREE_SHIPPING_THRESHOLD: z.coerce.number().nonnegative().default(75),
  FLAT_SHIPPING_COST: z.coerce.number().nonnegative().default(5.99),
  PAYPAL_ENV: z.enum(['sandbox', 'live']).default('sandbox'),
  PAYPAL_CLIENT_ID: z.string().optional(),
  PAYPAL_CLIENT_SECRET: z.string().optional(),
  /** Binance Pay merchant API credentials. Blank = Binance Pay disabled. */
  BINANCE_PAY_API_KEY: z.string().optional(),
  BINANCE_PAY_API_SECRET: z.string().optional(),
  BINANCE_PAY_BASE_URL: z.url().default('https://bpay.binanceapi.com'),
  /** Binance Pay charges in crypto. USDT follows the dollar one to one, which is how the USD total is charged. */
  BINANCE_PAY_CURRENCY: z.string().min(2).max(10).default('USDT'),
  /** Where the customer lands after paying or cancelling on Binance. */
  STOREFRONT_URL: z.url().default('http://localhost:4200'),
  /** Public address of this API, so Binance can notify payments (`<PUBLIC_API_URL>/api/checkout/binance/webhook`). Optional: the storefront also confirms on return. */
  PUBLIC_API_URL: z.url().optional(),
  /** Where the bolívar rate for Pago Móvil is read from. Must answer `{ rates: { usd }, updatedAt }`. */
  BCV_RATES_URL: z.url().default('https://bcv.justcarlux.dev/api/v1/rates'),
  /** Public MRW Venezuela agencies catalog used to prefill shipping addresses. */
  MRW_AGENCIES_URL: z.url().default('https://mrwve.com/api/agencias'),
  /** Cloudflare Turnstile keys for the sign-up bot check. Both blank = no check. */
  TURNSTILE_SITE_KEY: z.string().optional(),
  TURNSTILE_SECRET_KEY: z.string().optional(),
  /** Sign-up fallback for when Turnstile is missing, blocked or down: type the random characters of a picture. On by default. */
  TEXT_CAPTCHA_ENABLED: z.stringbool().default(true),
  /** Brevo transactional email. Blank key or sender = no emails are sent. */
  BREVO_API_KEY: z.string().optional(),
  /** Sender address; it must be a verified sender (or on an authenticated domain) in Brevo. */
  MAIL_FROM_EMAIL: z.email().optional(),
  MAIL_FROM_NAME: z.string().min(1).max(80).default('Baddies'),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Validates and coerces the raw process environment once at boot. The app refuses to start on invalid config.
 */
export function validateEnv(raw: Record<string, unknown>): Env {
  const normalized = Object.fromEntries(
    Object.entries(raw).filter(([, value]) => value !== '' && value !== undefined),
  );
  const parsed = envSchema.safeParse(normalized);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(parsed.error)}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === 'production') {
    const problems: string[] = [];
    if (normalized.ADMIN_PASSWORD === undefined || env.ADMIN_PASSWORD === 'admin123' || env.ADMIN_PASSWORD.length < 12) {
      problems.push('ADMIN_PASSWORD must be set explicitly to a strong value (12+ characters, not the default)');
    }
    if (normalized.CORS_ORIGINS === undefined) {
      problems.push('CORS_ORIGINS must be set explicitly');
    }
    if (Boolean(normalized.TURNSTILE_SITE_KEY) !== Boolean(normalized.TURNSTILE_SECRET_KEY)) {
      problems.push('TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must be set together');
    }
    if (Boolean(normalized.BREVO_API_KEY) !== Boolean(normalized.MAIL_FROM_EMAIL)) {
      problems.push('BREVO_API_KEY and MAIL_FROM_EMAIL must be set together');
    }
    if (problems.length) {
      throw new Error(`Invalid production configuration:\n- ${problems.join('\n- ')}`);
    }
    if (normalized.SWAGGER_ENABLED === undefined) {
      env.SWAGGER_ENABLED = false;
    }
  }
  return env;
}
