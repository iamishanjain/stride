import { randomBytes } from 'node:crypto';
import { Writable } from 'node:stream';
import { generate } from 'otplib';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../src/app';
import { loadConfig, type Config } from '../../src/config/env';
import { HealthService } from '../../src/modules/health/health.service';
import { createV1 } from '../../src/modules/v1.module';
import { normalizeEmail } from '../../src/modules/auth/password-auth.service';
import { createPrismaDatabase, type PrismaDatabase } from '../../src/platform/db/prisma';
import type { DbScope, Tx, UnitOfWork } from '../../src/platform/db/unit-of-work';
import { MemoryEmailSender } from '../../src/platform/email/email-sender';
import type {
  ProviderClaims,
  ProviderVerifier,
} from '../../src/platform/identity/provider-verifier';
import { createLogger } from '../../src/platform/logging/logger';
import { PasswordHasher } from '../../src/platform/security/password-hasher';
import type { Clock } from '../../src/platform/time/clock';
import { newId } from '../../src/platform/id';
import { TEST_ENV } from './build-test-app';

export const DATABASE_URL = process.env.TEST_DATABASE_URL;

export const STRONG_PASSWORD = 'violet trampoline hedgehog sunrise';
export const OTHER_PASSWORD = 'granite lantern whisper meadow tide';

/** A clock tests can move forward to cross lockouts, expiries and session lifetimes without sleeping. */
export class MutableClock implements Clock {
  private offsetMs = 0;
  now(): Date {
    return new Date(Date.now() + this.offsetMs);
  }
  advance(ms: number): void {
    this.offsetMs += ms;
  }
}

/** Stands in for Google/Apple: tests register which token means which claims. */
export class FakeVerifier implements ProviderVerifier {
  private readonly tokens = new Map<string, ProviderClaims>();
  issue(claims: Partial<ProviderClaims> & { subject: string; nonce?: string }): string {
    const token = `fake-${randomBytes(12).toString('hex')}-padding`;
    this.tokens.set(token, {
      email: null,
      emailVerified: false,
      nonce: undefined,
      name: undefined,
      ...claims,
    });
    return token;
  }
  verify(idToken: string): Promise<ProviderClaims | null> {
    return Promise.resolve(this.tokens.get(idToken) ?? null);
  }
}

export interface Harness {
  readonly app: Express;
  readonly config: Config;
  /** Superuser connection: bypasses row-level security. For arranging and inspecting data, never for the app. */
  readonly db: PrismaDatabase;
  /** What the application uses: every transaction runs as the unprivileged `stride_app` role, so RLS applies. */
  readonly uow: UnitOfWork;
  readonly email: MemoryEmailSender;
  readonly clock: MutableClock;
  readonly google: FakeVerifier;
  readonly apple: FakeVerifier;
  readonly hasher: PasswordHasher;
  readonly logLines: string[];
  close(): Promise<void>;
}

export interface HarnessOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly rateLimits?: {
    general: { windowMs: number; limit: number };
    credential: { windowMs: number; limit: number };
  };
}

export function bootstrap(options: HarnessOptions = {}): Harness {
  if (!DATABASE_URL) throw new Error('TEST_DATABASE_URL is required for integration tests');
  const logLines: string[] = [];
  const logger = createLogger({
    level: 'info',
    destination: new Writable({
      write(chunk: Buffer, _enc, cb) {
        logLines.push(chunk.toString());
        cb();
      },
    }),
  });
  const config = loadConfig({ ...TEST_ENV, DATABASE_URL, ...options.env });
  // One connection: the embedded test Postgres serves a single session at a time.
  const db = createPrismaDatabase({ DATABASE_URL, DATABASE_POOL_MAX: 1 }, logger);
  const uow: UnitOfWork = {
    run: <T>(scope: DbScope, work: (tx: Tx) => Promise<T>) =>
      db.run(scope, async (tx) => {
        await tx.$executeRaw`SET LOCAL ROLE stride_app`;
        return work(tx);
      }),
  };
  const email = new MemoryEmailSender();
  const clock = new MutableClock();
  const google = new FakeVerifier();
  const apple = new FakeVerifier();
  const { router } = createV1({
    config,
    logger,
    uow,
    email,
    verifiers: { google, apple },
    clock,
    rateLimits: options.rateLimits ?? {
      general: { windowMs: 60_000, limit: 100_000 },
      credential: { windowMs: 60_000, limit: 100_000 },
    },
  });
  const app = createApp({
    config,
    logger,
    healthService: new HealthService(db, config.READINESS_TIMEOUT_MS),
    v1: router,
  });
  const hasher = new PasswordHasher({
    pepper: config.PASSWORD_PEPPER,
    memoryKib: config.ARGON2_MEMORY_KIB,
    timeCost: config.ARGON2_TIME_COST,
    parallelism: config.ARGON2_PARALLELISM,
    maxConcurrent: config.ARGON2_MAX_CONCURRENT,
  });
  return {
    app,
    config,
    db,
    uow,
    email,
    clock,
    google,
    apple,
    hasher,
    logLines,
    close: () => db.close(),
  };
}

let counter = 0;
export const uniqueEmail = (label = 'user'): string =>
  `${label}-${String(++counter)}-${randomBytes(3).toString('hex')}@example.com`;

export const api = (h: Harness) => request(h.app);

/** The link the app emailed, e.g. the token after `?token=`. */
export function tokenFromEmail(h: Harness, to: string): string {
  const message = h.email.last(to);
  const match = message ? /token=([A-Za-z0-9_-]+)/.exec(message.text) : null;
  if (!match?.[1]) throw new Error(`no link emailed to ${to}`);
  return match[1];
}

export interface TestAccount {
  readonly email: string;
  readonly password: string;
  readonly userId: string;
}

/** Registers by email, follows the emailed link, and returns the account (not yet signed in). */
export async function registerVerified(
  h: Harness,
  password = STRONG_PASSWORD,
  label = 'user',
): Promise<TestAccount> {
  const email = uniqueEmail(label);
  const reg = await api(h)
    .post('/v1/auth/register')
    .send({ email, password, displayName: 'Test Runner', ageConfirmed18: true });
  if (reg.status !== 202)
    throw new Error(`register failed: ${String(reg.status)} ${JSON.stringify(reg.body)}`);
  const verify = await api(h)
    .post('/v1/auth/email/verify')
    .send({ token: tokenFromEmail(h, email) });
  if (verify.status !== 204) throw new Error(`verify failed: ${String(verify.status)}`);
  const identity = await h.db.client.authIdentity.findFirstOrThrow({
    where: { provider: 'password', providerSubject: normalizeEmail(email) },
  });
  return { email, password, userId: identity.userId };
}

export interface Session {
  readonly accessToken: string;
  readonly refreshToken: string;
}

export async function login(
  h: Harness,
  account: Pick<TestAccount, 'email' | 'password'>,
): Promise<Session> {
  const res = await api(h)
    .post('/v1/auth/login')
    .send({ email: account.email, password: account.password });
  if (res.status !== 200 || !res.body.accessToken)
    throw new Error(`login failed: ${String(res.status)} ${JSON.stringify(res.body)}`);
  return {
    accessToken: res.body.accessToken as string,
    refreshToken: res.body.refreshToken as string,
  };
}

export const bearer = (token: string): [string, string] => ['Authorization', `Bearer ${token}`];

/** A valid current authenticator code for a base32 secret, computed from the harness clock. */
export const totpNow = (h: Harness, secret: string): Promise<string> =>
  generate({ secret, epoch: Math.floor(h.clock.now().getTime() / 1000) });

/** Creates an administrator directly in the database, the way the operator script does. */
export async function createAdmin(
  h: Harness,
  role: 'admin' | 'superadmin' | 'moderator' = 'admin',
): Promise<TestAccount> {
  const email = uniqueEmail('admin');
  const password = STRONG_PASSWORD;
  const userId = newId();
  const normalized = normalizeEmail(email);
  await h.db.client.user.create({
    data: { id: userId, displayName: 'Admin', role, mfaRequired: true, ageConfirmedAt: new Date() },
  });
  await h.db.client.authIdentity.create({
    data: {
      id: newId(),
      userId,
      provider: 'password',
      providerSubject: normalized,
      email,
      emailNormalized: normalized,
      emailVerifiedAt: new Date(),
    },
  });
  await h.db.client.passwordCredential.create({
    data: { userId, passwordHash: await h.hasher.hash(password) },
  });
  return { email, password, userId };
}

/** Signs an admin in all the way through authenticator enrolment and returns an MFA-verified session. */
export async function adminSession(
  h: Harness,
  account: TestAccount,
): Promise<Session & { secret: string }> {
  const first = await api(h)
    .post('/v1/auth/login')
    .send({ email: account.email, password: account.password, client: 'admin' });
  if (first.body.status !== 'mfa_enrollment_required')
    throw new Error(`unexpected admin login: ${JSON.stringify(first.body)}`);
  const challengeToken = first.body.challengeToken as string;
  const start = await api(h).post('/v1/auth/mfa/enroll/start').send({ challengeToken });
  const secret = start.body.secret as string;
  const confirm = await api(h)
    .post('/v1/auth/mfa/enroll/confirm')
    .send({ challengeToken, code: await totpNow(h, secret) });
  if (confirm.status !== 200) throw new Error(`enrol failed: ${JSON.stringify(confirm.body)}`);
  const cookie =
    (confirm.headers['set-cookie'] as unknown as string[] | undefined)?.find((c) =>
      c.startsWith('stride_rt='),
    ) ?? '';
  return { accessToken: confirm.body.accessToken as string, refreshToken: cookie, secret };
}
