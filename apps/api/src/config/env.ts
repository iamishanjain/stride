import { z } from 'zod';

/** Thrown when the environment is invalid. The message names the settings, never their values. */
export class ConfigError extends Error {
  constructor(readonly issues: readonly string[]) {
    super(`Invalid configuration:\n${issues.map((issue) => `  - ${issue}`).join('\n')}`);
    this.name = 'ConfigError';
  }
}

const csv = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0),
  );

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: z
      .string()
      .min(1)
      .refine(
        (value) => /^postgres(ql)?:\/\//.test(value),
        'must be a postgres:// or postgresql:// URL',
      ),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    WEB_ORIGINS: csv,
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(15_000),
    BODY_LIMIT_BYTES: z.coerce.number().int().min(1024).max(10_000_000).default(262_144),
    READINESS_TIMEOUT_MS: z.coerce.number().int().min(100).max(10_000).default(2000),

    // --- Phase 1: tokens, sessions, passwords, MFA, providers, email ---
    /** PKCS#8 PEM of an EC P-256 key. Optional outside production (an ephemeral key is generated and logged as a warning). */
    JWT_PRIVATE_KEY: z.string().optional(),
    JWT_KEY_ID: z.string().min(1).max(32).default('k1'),
    /** JSON object {kid: publicKeyPem} of retired keys that may still verify tokens during a rotation. */
    JWT_PUBLIC_KEYS: z.string().optional(),
    JWT_ISSUER: z.string().min(1).default('https://api.stride.app'),
    JWT_AUDIENCE: z.string().min(1).default('stride'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    /** Absolute lifetime of a login (refreshing never extends past it) for non-admin users. */
    SESSION_MAX_DAYS: z.coerce.number().int().min(1).max(365).default(90),
    ADMIN_SESSION_HOURS: z.coerce.number().int().min(1).max(24).default(8),
    MFA_CHALLENGE_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
    NONCE_TTL_SECONDS: z.coerce.number().int().min(60).max(1800).default(600),
    /** Secret mixed into every password before Argon2id. Lives in the secret manager, never in the database. */
    PASSWORD_PEPPER: z.string().min(32, 'must be at least 32 characters'),
    ARGON2_MEMORY_KIB: z.coerce.number().int().min(4096).max(1_048_576).default(65_536),
    ARGON2_TIME_COST: z.coerce.number().int().min(1).max(10).default(3),
    ARGON2_PARALLELISM: z.coerce.number().int().min(1).max(8).default(1),
    ARGON2_MAX_CONCURRENT: z.coerce.number().int().min(1).max(32).default(4),
    /** 32 random bytes, base64. Encrypts TOTP secrets at rest. */
    MFA_ENCRYPTION_KEY: z
      .string()
      .refine(
        (value) => Buffer.from(value, 'base64').length === 32,
        'must be 32 bytes, base64 encoded',
      ),
    GOOGLE_CLIENT_IDS: csv,
    APPLE_CLIENT_IDS: csv,
    EMAIL_DRIVER: z.enum(['log', 'ses']).default('log'),
    EMAIL_FROM: z.string().default('Stride <no-reply@stride.app>'),
    SES_REGION: z.string().default('ap-south-1'),
    /** Where email links point (the dashboard). */
    APP_BASE_URL: z.string().default('http://localhost:5173'),
    IP_HASH_SALT: z.string().min(16, 'must be at least 16 characters'),
    FLAG_CACHE_SECONDS: z.coerce.number().int().min(0).max(300).default(15),
  })
  .superRefine((env, ctx) => {
    const fail = (path: string, message: string) => {
      ctx.addIssue({ code: 'custom', path: [path], message });
    };

    for (const origin of env.WEB_ORIGINS) {
      let parsed: URL | null = null;
      try {
        parsed = new URL(origin);
      } catch {
        fail('WEB_ORIGINS', 'every entry must be an exact origin like https://app.example.com');
        continue;
      }
      if (origin === '*' || parsed.origin !== origin) {
        fail(
          'WEB_ORIGINS',
          'entries must be exact origins with no path or trailing slash (no wildcards)',
        );
      }
      if (env.NODE_ENV === 'production' && parsed.protocol !== 'https:') {
        fail('WEB_ORIGINS', 'production origins must use https');
      }
    }

    if (env.NODE_ENV === 'production') {
      if (!env.JWT_PRIVATE_KEY) fail('JWT_PRIVATE_KEY', 'required in production');
      if (env.EMAIL_DRIVER !== 'ses') fail('EMAIL_DRIVER', 'production must send real email (ses)');
      if (!env.APP_BASE_URL.startsWith('https://'))
        fail('APP_BASE_URL', 'production must use https');
      if (env.ARGON2_MEMORY_KIB < 19_456 || env.ARGON2_TIME_COST < 2)
        fail(
          'ARGON2_MEMORY_KIB',
          'production Argon2id cost is below the OWASP minimum (19 MiB, 2 iterations)',
        );
      const sslmode = /[?&]sslmode=([^&]+)/.exec(env.DATABASE_URL)?.[1];
      if (sslmode !== 'require' && sslmode !== 'verify-full' && sslmode !== 'verify-ca') {
        fail('DATABASE_URL', 'production requires TLS: add sslmode=require (or verify-full)');
      }
    }
  });

export type Config = Readonly<z.infer<typeof EnvSchema>> & { readonly isProduction: boolean };

/** Parses and validates the environment once, at boot. The process refuses to start if anything is wrong. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    throw new ConfigError(
      parsed.error.issues.map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`),
    );
  }
  return Object.freeze({ ...parsed.data, isProduction: parsed.data.NODE_ENV === 'production' });
}
