import type { LoginRequest, RegisterRequest } from '@stride/contracts';
import { isUniqueViolation } from '../../platform/db/errors';
import { asSystem, type Tx, type UnitOfWork } from '../../platform/db/unit-of-work';
import type { EmailSender, OutboundEmail } from '../../platform/email/email-sender';
import {
  EmailNotVerifiedError,
  FeatureDisabledError,
  InvalidCredentialsError,
  InvalidTokenError,
  ValidationError,
} from '../../platform/errors/app-error';
import { newId } from '../../platform/id';
import type { Logger } from '../../platform/logging/logger';
import { randomToken, sha256Hex } from '../../platform/security/crypto';
import type { PasswordHasher } from '../../platform/security/password-hasher';
import { checkPasswordStrength } from '../../platform/security/password-policy';
import type { Clock } from '../../platform/time/clock';
import type { AuditService } from '../audit/audit.service';
import type { FlagReader } from '../flags/flag.service';
import type { UsersRepository } from '../users/users.repository';
import { isPrivileged, type RequestContext, type SignInResult } from './auth.types';
import type { AuthTokensRepository } from './auth-tokens.repository';
import type { SessionsRepository } from './sessions.repository';
import type { SignInFlow } from './sign-in-flow';

export const AGE_CONSENT = { kind: 'age_18', version: 'age-18-v1' } as const;
const VERIFY_TTL_MS = 24 * 3_600_000;
const RESET_TTL_MS = 30 * 60_000;
const LOCK_AFTER_FAILURES = 5;
const NO_USER = '00000000-0000-0000-0000-000000000000';

export const normalizeEmail = (email: string): string =>
  email.trim().normalize('NFKC').toLowerCase();

/** Lockout back-off: 30 s after the 5th wrong password, doubling per further failure, never more than an hour. */
export const lockSeconds = (failures: number): number =>
  Math.min(30 * 2 ** Math.max(0, failures - LOCK_AFTER_FAILURES), 3600);

export interface PasswordAuthDeps {
  readonly uow: UnitOfWork;
  readonly users: UsersRepository;
  readonly sessions: SessionsRepository;
  readonly tokensRepo: AuthTokensRepository;
  readonly hasher: PasswordHasher;
  readonly flow: SignInFlow;
  readonly audit: AuditService;
  readonly flags: FlagReader;
  readonly email: EmailSender;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly appBaseUrl: string;
}

/**
 * Email and password. Every response is built so an outsider cannot tell whether an email address has an account:
 * registration and "forgot password" always answer the same way, and a wrong password, an unknown email and a locked
 * account are one error that takes about the same time (an Argon2 verification is always performed).
 */
export class PasswordAuthService {
  constructor(private readonly d: PasswordAuthDeps) {}

  async register(input: RegisterRequest, context: RequestContext): Promise<void> {
    const email = normalizeEmail(input.email);
    const strength = checkPasswordStrength(input.password, {
      email,
      displayName: input.displayName,
    });
    if (!strength.ok)
      throw new ValidationError('The password is not acceptable.', [
        { path: 'password', message: strength.message },
      ]);

    // Always hash, even when the address turns out to be taken, so both outcomes cost the same.
    const passwordHash = await this.d.hasher.hash(input.password);
    const now = this.d.clock.now();
    const verification = randomToken(32);

    let created = false;
    try {
      created = await this.d.uow.run(asSystem, async (tx) => {
        if (await this.d.users.findIdentity(tx, 'password', email)) return false;
        const userId = newId();
        await this.d.users.create(tx, {
          id: userId,
          displayName: input.displayName.trim(),
          ageConfirmedAt: now,
        });
        await this.d.users.createIdentity(tx, {
          id: newId(),
          userId,
          provider: 'password',
          providerSubject: email,
          email: input.email.trim(),
          emailNormalized: email,
          emailVerifiedAt: null,
        });
        await this.d.users.createCredential(tx, userId, passwordHash);
        await this.d.users.recordConsent(tx, { id: newId(), userId, ...AGE_CONSENT });
        await this.d.tokensRepo.createEmailToken(tx, {
          id: newId(),
          userId,
          purpose: 'verify_email',
          tokenHash: sha256Hex(verification),
          expiresAt: new Date(now.getTime() + VERIFY_TTL_MS),
        });
        await this.d.audit.record(
          tx,
          {
            actorUserId: userId,
            action: 'auth.register',
            entity: 'user',
            entityId: userId,
            metadata: { method: 'password' },
          },
          context,
        );
        return true;
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error; // a concurrent registration of the same address: treat as "already exists"
    }

    if (created) {
      this.dispatch({
        to: input.email.trim(),
        subject: 'Confirm your Stride email',
        text: `Welcome to Stride.\n\nConfirm your email address:\n${this.d.appBaseUrl}/verify-email?token=${verification}\n\nThe link works for 24 hours. If you did not create an account, ignore this message.`,
      });
    } else {
      this.dispatch({
        to: input.email.trim(),
        subject: 'Someone tried to create a Stride account with your email',
        text: `Someone just tried to sign up with this address, but it already has a Stride account.\n\nIf that was you, sign in, or reset your password at ${this.d.appBaseUrl}/forgot-password.\nIf not, you can ignore this message.`,
      });
    }
  }

  async login(input: LoginRequest, context: RequestContext): Promise<SignInResult> {
    // The admin console has its own kill switch, so turning off public password sign-in never locks admins out.
    const flag = context.client === 'admin' ? 'auth.admin_login' : 'auth.password';
    if (!(await this.d.flags.isEnabled(flag, { client: context.client })))
      throw new FeatureDisabledError('This feature is not available.');
    const email = normalizeEmail(input.email);
    const found = await this.d.uow.run(asSystem, async (tx) => {
      const identity = await this.d.users.findIdentity(tx, 'password', email);
      // Same three queries whether or not the account exists (unknown: they match nothing), so lookup time says nothing.
      const user = await this.d.users.findById(tx, identity?.userId ?? NO_USER);
      const credential = await this.d.users.getCredential(tx, identity?.userId ?? NO_USER);
      return identity && user && credential ? { identity, user, credential } : null;
    });

    const now = this.d.clock.now();
    const locked =
      found?.credential.lockedUntil !== undefined &&
      found.credential.lockedUntil !== null &&
      found.credential.lockedUntil > now;
    if (!found || locked) {
      await this.d.hasher.verifyAgainstDummy(input.password);
      await this.recordFailure(
        found && !locked ? found.user.id : null,
        found?.user.id ?? null,
        locked ? 'locked' : 'unknown_account',
        now,
        context,
      );
      throw new InvalidCredentialsError('Email or password is incorrect.');
    }

    const valid = await this.d.hasher.verify(found.credential.passwordHash, input.password);
    if (!valid) {
      await this.recordFailure(found.user.id, found.user.id, 'bad_password', now, context);
      throw new InvalidCredentialsError('Email or password is incorrect.');
    }

    // The password is right. Anything below that is not "wrong credentials" is only said to someone who proved they know it.
    const upgraded = this.d.hasher.needsRehash(found.credential.passwordHash)
      ? await this.d.hasher.hash(input.password)
      : null;
    const outcome = await this.d.uow.run(asSystem, async (tx) => {
      await this.d.users.clearFailures(tx, found.user.id);
      if (upgraded) await this.d.users.setPasswordHash(tx, found.user.id, upgraded);
      if (found.user.status !== 'active') return { denied: 'inactive' as const };
      if (context.client === 'admin' && !isPrivileged(found.user.role))
        return { denied: 'not_admin' as const };
      if (!found.identity.emailVerifiedAt) return { denied: 'unverified' as const };
      await this.d.audit.record(
        tx,
        {
          actorUserId: found.user.id,
          action: 'auth.login',
          entity: 'user',
          entityId: found.user.id,
          metadata: { method: 'password' },
        },
        context,
      );
      return { result: await this.d.flow.complete(tx, found.user, ['pwd'], context) };
    });

    if ('result' in outcome) return outcome.result;
    if (outcome.denied === 'unverified') {
      await this.sendVerification(found.user.id, found.identity.email ?? email);
      throw new EmailNotVerifiedError('Confirm your email first. We sent you a new link.');
    }
    throw new InvalidCredentialsError('Email or password is incorrect.');
  }

  /** Always succeeds from the caller's point of view. */
  async forgotPassword(emailInput: string, context: RequestContext): Promise<void> {
    const email = normalizeEmail(emailInput);
    const token = randomToken(32);
    const now = this.d.clock.now();
    const target = await this.d.uow.run(asSystem, async (tx) => {
      const identity = await this.d.users.findIdentity(tx, 'password', email);
      if (!identity) return null;
      const user = await this.d.users.findById(tx, identity.userId);
      if (user?.status !== 'active') return null;
      await this.d.tokensRepo.invalidateEmailTokens(tx, user.id, 'reset_password', now);
      await this.d.tokensRepo.createEmailToken(tx, {
        id: newId(),
        userId: user.id,
        purpose: 'reset_password',
        tokenHash: sha256Hex(token),
        expiresAt: new Date(now.getTime() + RESET_TTL_MS),
      });
      await this.d.audit.record(
        tx,
        {
          actorUserId: user.id,
          action: 'auth.password_reset_requested',
          entity: 'user',
          entityId: user.id,
        },
        context,
      );
      return identity.email ?? email;
    });
    if (target) {
      this.dispatch({
        to: target,
        subject: 'Reset your Stride password',
        text: `Use this link to choose a new password:\n${this.d.appBaseUrl}/reset-password?token=${token}\n\nIt works once, for 30 minutes. If you did not ask for this, ignore this message: your password has not changed.`,
      });
    }
  }

  async resetPassword(token: string, password: string, context: RequestContext): Promise<void> {
    const now = this.d.clock.now();
    // Check strength before consuming the link, so a weak password does not burn a good one.
    const strength = checkPasswordStrength(password, {});
    if (!strength.ok)
      throw new ValidationError('The password is not acceptable.', [
        { path: 'password', message: strength.message },
      ]);
    const passwordHash = await this.d.hasher.hash(password);
    await this.d.uow.run(asSystem, async (tx) => {
      const consumed = await this.d.tokensRepo.consumeEmailToken(
        tx,
        sha256Hex(token),
        'reset_password',
        now,
      );
      if (!consumed) throw new InvalidTokenError('This link is invalid or has expired.');
      await this.d.users.setPasswordHash(tx, consumed.userId, passwordHash);
      // Receiving the link proves the mailbox is theirs.
      await this.d.users.verifyEmail(tx, consumed.userId, now);
      // Whoever had the old password (or a stolen session) is signed out everywhere.
      await this.d.sessions.revokeAllForUser(tx, consumed.userId, 'password_reset', now);
      await this.d.audit.record(
        tx,
        {
          actorUserId: consumed.userId,
          action: 'auth.password_reset',
          entity: 'user',
          entityId: consumed.userId,
        },
        context,
      );
    });
  }

  async verifyEmail(token: string, context: RequestContext): Promise<void> {
    const now = this.d.clock.now();
    await this.d.uow.run(asSystem, async (tx) => {
      const consumed = await this.d.tokensRepo.consumeEmailToken(
        tx,
        sha256Hex(token),
        'verify_email',
        now,
      );
      if (!consumed) throw new InvalidTokenError('This link is invalid or has expired.');
      await this.d.users.verifyEmail(tx, consumed.userId, now);
      await this.d.audit.record(
        tx,
        {
          actorUserId: consumed.userId,
          action: 'auth.email_verified',
          entity: 'user',
          entityId: consumed.userId,
        },
        context,
      );
    });
  }

  private async sendVerification(userId: string, to: string): Promise<void> {
    const token = randomToken(32);
    const now = this.d.clock.now();
    await this.d.uow.run(asSystem, async (tx: Tx) => {
      await this.d.tokensRepo.invalidateEmailTokens(tx, userId, 'verify_email', now);
      await this.d.tokensRepo.createEmailToken(tx, {
        id: newId(),
        userId,
        purpose: 'verify_email',
        tokenHash: sha256Hex(token),
        expiresAt: new Date(now.getTime() + VERIFY_TTL_MS),
      });
    });
    this.dispatch({
      to,
      subject: 'Confirm your Stride email',
      text: `Confirm your email address:\n${this.d.appBaseUrl}/verify-email?token=${token}\n\nThe link works for 24 hours.`,
    });
  }

  /**
   * Bookkeeping for a failed login, shaped so every failure costs the database the same: one counter statement and one
   * audit insert, whether the account is real, locked or unknown. Otherwise the response time would tell an attacker
   * which emails exist. `countFor` is the account whose counter moves (null: none, run the equivalent no-op).
   */
  private async recordFailure(
    countFor: string | null,
    actor: string | null,
    reason: string,
    now: Date,
    context: RequestContext,
  ): Promise<void> {
    await this.d.uow.run(asSystem, async (tx) => {
      let failures = 0;
      if (countFor) {
        failures = await this.d.users.recordFailedAttempt(tx, countFor);
        if (failures >= LOCK_AFTER_FAILURES)
          await this.d.users.lockUntil(
            tx,
            countFor,
            new Date(now.getTime() + lockSeconds(failures) * 1000),
          );
      } else {
        await this.d.users.recordFailedAttemptNoop(tx);
      }
      await this.d.audit.record(
        tx,
        {
          actorUserId: actor,
          action: 'auth.login_failed',
          entity: 'user',
          entityId: actor,
          metadata: { reason, failures },
        },
        context,
      );
    });
  }

  /** Sent without waiting, so response time does not reveal whether an address exists. A failure is logged, never shown. */
  private dispatch(message: OutboundEmail): void {
    void this.d.email.send(message).catch((error: unknown) => {
      this.d.logger.error(
        { err: error instanceof Error ? error.message : 'unknown' },
        'email send failed',
      );
    });
  }
}
