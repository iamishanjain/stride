import { Router } from 'express';
import type { Config } from '../config/env';
import type { UnitOfWork } from '../platform/db/unit-of-work';
import type { EmailSender } from '../platform/email/email-sender';
import { csrfGuard } from '../platform/http/csrf';
import { rateLimiter } from '../platform/http/rate-limit';
import type { ProviderVerifier } from '../platform/identity/provider-verifier';
import type { Logger } from '../platform/logging/logger';
import { AttemptLimiter } from '../platform/security/attempt-limiter';
import { PasswordHasher } from '../platform/security/password-hasher';
import { TokenService, generateSigningKeyPemSync } from '../platform/security/token-service';
import { systemClock, type Clock } from '../platform/time/clock';
import { AuditRepository } from './audit/audit.repository';
import { AuditService } from './audit/audit.service';
import { AccountService } from './auth/account.service';
import { AuthController } from './auth/auth.controller';
import { authRoutes } from './auth/auth.routes';
import { AuthTokensRepository } from './auth/auth-tokens.repository';
import { createAuthenticator } from './auth/authenticate';
import { MfaRepository } from './auth/mfa.repository';
import { MfaService } from './auth/mfa.service';
import { PasswordAuthService } from './auth/password-auth.service';
import { ProviderAuthService } from './auth/provider-auth.service';
import { createRefreshCookie } from './auth/refresh-cookie';
import { SessionService } from './auth/session.service';
import { SessionsRepository } from './auth/sessions.repository';
import { SignInFlow } from './auth/sign-in-flow';
import { FlagsController } from './flags/flags.controller';
import { flagsRoutes } from './flags/flags.routes';
import { FlagService } from './flags/flag.service';
import { FlagsRepository } from './flags/flags.repository';
import { UsersRepository } from './users/users.repository';

export interface V1Dependencies {
  readonly config: Config;
  readonly logger: Logger;
  readonly uow: UnitOfWork;
  readonly email: EmailSender;
  readonly verifiers: { google: ProviderVerifier; apple: ProviderVerifier };
  readonly clock?: Clock;
  /** Tests raise these so they can exercise the endpoints freely; production uses the defaults. */
  readonly rateLimits?: {
    general: { windowMs: number; limit: number };
    credential: { windowMs: number; limit: number };
  };
}

/**
 * Builds every Phase 1 service and returns the `/v1` router. This is the composition for the versioned API:
 * the only place these classes are constructed. Later phases add their modules here.
 */
export function createV1(deps: V1Dependencies): {
  router: Router;
  flags: FlagService;
  tokens: TokenService;
} {
  const { config, logger, uow } = deps;
  const clock = deps.clock ?? systemClock;

  let privateKeyPem = config.JWT_PRIVATE_KEY;
  if (!privateKeyPem) {
    // Config validation guarantees this only happens outside production.
    privateKeyPem = generateSigningKeyPemSync();
    logger.warn(
      'JWT_PRIVATE_KEY is not set: using a throw-away signing key. Tokens stop working on restart.',
    );
  }
  const extraPublicKeys = config.JWT_PUBLIC_KEYS
    ? (JSON.parse(config.JWT_PUBLIC_KEYS) as Record<string, string>)
    : {};
  const tokens = new TokenService({
    privateKeyPem,
    keyId: config.JWT_KEY_ID,
    extraPublicKeys,
    issuer: config.JWT_ISSUER,
    audience: config.JWT_AUDIENCE,
    accessTtlSeconds: config.ACCESS_TOKEN_TTL_SECONDS,
    challengeTtlSeconds: config.MFA_CHALLENGE_TTL_SECONDS,
  });
  const hasher = new PasswordHasher({
    pepper: config.PASSWORD_PEPPER,
    memoryKib: config.ARGON2_MEMORY_KIB,
    timeCost: config.ARGON2_TIME_COST,
    parallelism: config.ARGON2_PARALLELISM,
    maxConcurrent: config.ARGON2_MAX_CONCURRENT,
  });

  const users = new UsersRepository();
  const sessionsRepo = new SessionsRepository();
  const tokensRepo = new AuthTokensRepository();
  const mfaRepo = new MfaRepository();
  const audit = new AuditService(new AuditRepository(), config.IP_HASH_SALT);

  const flags = new FlagService(
    uow,
    new FlagsRepository(),
    audit,
    clock,
    config.FLAG_CACHE_SECONDS,
  );
  const account = new AccountService(uow, users, mfaRepo);
  const sessions = new SessionService(uow, sessionsRepo, users, tokens, audit, clock, {
    refreshTtlDays: config.REFRESH_TOKEN_TTL_DAYS,
    sessionMaxDays: config.SESSION_MAX_DAYS,
    adminSessionHours: config.ADMIN_SESSION_HOURS,
  });
  const flow = new SignInFlow(users, mfaRepo, sessions, tokens, account);
  const password = new PasswordAuthService({
    uow,
    users,
    sessions: sessionsRepo,
    tokensRepo,
    hasher,
    flow,
    audit,
    flags,
    email: deps.email,
    clock,
    logger,
    appBaseUrl: config.APP_BASE_URL.replace(/\/$/, ''),
  });
  const provider = new ProviderAuthService({
    uow,
    users,
    tokensRepo,
    verifiers: deps.verifiers,
    flow,
    audit,
    clock,
    nonceTtlSeconds: config.NONCE_TTL_SECONDS,
  });
  const mfa = new MfaService({
    uow,
    mfa: mfaRepo,
    users,
    tokens,
    hasher,
    flow,
    account,
    audit,
    clock,
    limiter: new AttemptLimiter(clock),
    encryptionKey: Buffer.from(config.MFA_ENCRYPTION_KEY, 'base64'),
  });

  const cookie = createRefreshCookie({
    production: config.NODE_ENV === 'production',
    maxAgeSeconds: config.REFRESH_TOKEN_TTL_DAYS * 86_400,
  });
  const authenticator = createAuthenticator({ tokens, uow, users, sessions: sessionsRepo, clock });
  const limits = deps.rateLimits ?? {
    general: { windowMs: 60_000, limit: 120 },
    credential: { windowMs: 10 * 60_000, limit: 30 },
  };
  const generalLimit = rateLimiter(limits.general);
  const credentialLimit = rateLimiter(limits.credential);

  const router = Router();
  router.use(
    authRoutes({
      controller: new AuthController({ password, provider, mfa, sessions, account, cookie }),
      flags,
      authenticate: authenticator.required,
      csrf: csrfGuard(cookie.name, config.WEB_ORIGINS),
      generalLimit,
      credentialLimit,
    }),
  );
  router.use(
    flagsRoutes({
      controller: new FlagsController(flags),
      flags,
      authenticate: authenticator.required,
      optionalAuthenticate: authenticator.optional,
      rateLimit: generalLimit,
    }),
  );
  return { router, flags, tokens };
}
