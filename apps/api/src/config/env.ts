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
