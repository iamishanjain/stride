import type { MfaVerifyRequest } from '@stride/contracts';
import { asSystem, type Tx, type UnitOfWork } from '../../platform/db/unit-of-work';
import {
  ConflictError,
  InvalidCredentialsError,
  RateLimitedError,
  UnauthorizedError,
} from '../../platform/errors/app-error';
import { newId } from '../../platform/id';
import type { AttemptLimiter } from '../../platform/security/attempt-limiter';
import { decryptSecret, encryptSecret } from '../../platform/security/crypto';
import type { PasswordHasher } from '../../platform/security/password-hasher';
import { newRecoveryCodes, normalizeRecoveryCode } from '../../platform/security/recovery-codes';
import type { TokenService } from '../../platform/security/token-service';
import { newTotpSecret, totpUri, verifyTotp } from '../../platform/security/totp';
import type { Clock } from '../../platform/time/clock';
import type { AuditService } from '../audit/audit.service';
import type { UsersRepository } from '../users/users.repository';
import type { AccountService } from './account.service';
import type { RequestContext, SignInResult } from './auth.types';
import type { MfaRepository } from './mfa.repository';
import type { SignInFlow } from './sign-in-flow';

export interface MfaDeps {
  readonly uow: UnitOfWork;
  readonly mfa: MfaRepository;
  readonly users: UsersRepository;
  readonly tokens: TokenService;
  readonly hasher: PasswordHasher;
  readonly flow: SignInFlow;
  readonly account: AccountService;
  readonly audit: AuditService;
  readonly clock: Clock;
  readonly limiter: AttemptLimiter;
  readonly encryptionKey: Buffer;
}

/** Authenticator-app (TOTP) enrolment and verification, plus single-use recovery codes. */
export class MfaService {
  constructor(private readonly d: MfaDeps) {}

  /** Second step of sign-in. Accepts an authenticator code or a recovery code, never both. */
  async verify(input: MfaVerifyRequest, context: RequestContext): Promise<SignInResult> {
    const claims = await this.d.tokens.verifyChallenge(input.challengeToken);
    if (claims?.purpose !== 'mfa_challenge') throw new UnauthorizedError('Sign in again.');
    const key = `mfa:${claims.userId}`;
    if (this.d.limiter.isLocked(key))
      throw new RateLimitedError('Too many attempts. Try again later.');

    const outcome = await this.d.uow.run(asSystem, async (tx) => {
      const user = await this.d.users.findById(tx, claims.userId);
      const totp = await this.d.mfa.getTotp(tx, claims.userId);
      if (user?.status !== 'active' || !totp?.confirmedAt) return { ok: false as const };

      let method: 'totp' | 'recovery' | null = null;
      if (input.code !== undefined) {
        const result = await verifyTotp(
          decryptSecret(totp.secretEncrypted, this.d.encryptionKey),
          input.code,
          this.d.clock.now().getTime(),
          totp.lastUsedStep,
        );
        // advanceStep is atomic: two requests carrying the same code cannot both pass.
        if (result.valid && (await this.d.mfa.advanceStep(tx, user.id, result.step)))
          method = 'totp';
      } else if (input.recoveryCode !== undefined) {
        method = (await this.useRecoveryCode(tx, user.id, input.recoveryCode)) ? 'recovery' : null;
      }
      if (!method) return { ok: false as const, userId: user.id };

      await this.d.audit.record(
        tx,
        {
          actorUserId: user.id,
          action: 'auth.mfa_passed',
          entity: 'user',
          entityId: user.id,
          metadata: { method },
        },
        context,
      );
      const ctx: RequestContext = { ...context, client: claims.client };
      return {
        ok: true as const,
        result: await this.d.flow.issue(tx, user, [...claims.amr, 'mfa'], ctx),
      };
    });

    if (!outcome.ok) {
      this.d.limiter.recordFailure(key);
      throw new InvalidCredentialsError('That code is not valid.');
    }
    this.d.limiter.reset(key);
    return outcome.result;
  }

  /** Begins enrolment (signed-in user, or someone holding an `mfa_enroll` challenge). Returns the secret to show once. */
  async startEnrollment(userId: string): Promise<{ secret: string; otpauthUri: string }> {
    return this.d.uow.run(asSystem, async (tx) => {
      const user = await this.d.users.findById(tx, userId);
      if (user?.status !== 'active') throw new UnauthorizedError('Sign in again.');
      const secret = newTotpSecret();
      if (
        !(await this.d.mfa.savePendingTotp(tx, userId, encryptSecret(secret, this.d.encryptionKey)))
      ) {
        throw new ConflictError('Two-step verification is already on.');
      }
      const me = await this.d.account.buildMe(tx, user);
      return { secret, otpauthUri: totpUri(secret, me.email ?? user.displayName) };
    });
  }

  /** Completes enrolment with a first valid code and returns the recovery codes: shown once, stored only as hashes. */
  async confirmEnrollment(
    userId: string,
    code: string,
    context: RequestContext,
  ): Promise<string[]> {
    const key = `mfa:${userId}`;
    if (this.d.limiter.isLocked(key))
      throw new RateLimitedError('Too many attempts. Try again later.');
    const codes = await this.d.uow.run(asSystem, (tx) =>
      this.confirmInTx(tx, userId, code, context),
    );
    if (!codes) {
      this.d.limiter.recordFailure(key);
      throw new InvalidCredentialsError('That code is not valid.');
    }
    this.d.limiter.reset(key);
    return codes;
  }

  /** Enrolment that is part of signing in: privileged accounts must have an authenticator before they get a session. */
  async startFromChallenge(
    challengeToken: string,
  ): Promise<{ secret: string; otpauthUri: string }> {
    const claims = await this.d.tokens.verifyChallenge(challengeToken);
    if (claims?.purpose !== 'mfa_enroll') throw new UnauthorizedError('Sign in again.');
    return this.startEnrollment(claims.userId);
  }

  async confirmFromChallenge(
    challengeToken: string,
    code: string,
    context: RequestContext,
  ): Promise<SignInResult> {
    const claims = await this.d.tokens.verifyChallenge(challengeToken);
    if (claims?.purpose !== 'mfa_enroll') throw new UnauthorizedError('Sign in again.');
    const key = `mfa:${claims.userId}`;
    if (this.d.limiter.isLocked(key))
      throw new RateLimitedError('Too many attempts. Try again later.');
    const outcome = await this.d.uow.run(asSystem, async (tx) => {
      const recoveryCodes = await this.confirmInTx(tx, claims.userId, code, context);
      if (!recoveryCodes) return null;
      const user = await this.d.users.findById(tx, claims.userId);
      if (user?.status !== 'active') return null;
      const ctx: RequestContext = { ...context, client: claims.client };
      return this.d.flow.issue(tx, user, [...claims.amr, 'mfa'], ctx, recoveryCodes);
    });
    if (!outcome) {
      this.d.limiter.recordFailure(key);
      throw new InvalidCredentialsError('That code is not valid.');
    }
    this.d.limiter.reset(key);
    return outcome;
  }

  private async confirmInTx(
    tx: Tx,
    userId: string,
    code: string,
    context: RequestContext,
  ): Promise<string[] | null> {
    const totp = await this.d.mfa.getTotp(tx, userId);
    if (!totp || totp.confirmedAt) return null;
    const result = await verifyTotp(
      decryptSecret(totp.secretEncrypted, this.d.encryptionKey),
      code,
      this.d.clock.now().getTime(),
      null,
    );
    if (!result.valid) return null;
    await this.d.mfa.confirmTotp(tx, userId, this.d.clock.now(), result.step);
    const codes = newRecoveryCodes();
    const rows = await Promise.all(
      codes.map(async (plain) => ({
        id: newId(),
        codeHash: await this.d.hasher.hash(normalizeRecoveryCode(plain)),
      })),
    );
    await this.d.mfa.replaceRecoveryCodes(tx, userId, rows);
    await this.d.audit.record(
      tx,
      { actorUserId: userId, action: 'auth.mfa_enrolled', entity: 'user', entityId: userId },
      context,
    );
    return codes;
  }

  private async useRecoveryCode(tx: Tx, userId: string, input: string): Promise<boolean> {
    const normalized = normalizeRecoveryCode(input);
    for (const row of await this.d.mfa.listUnusedRecoveryCodes(tx, userId)) {
      if (await this.d.hasher.verify(row.codeHash, normalized)) {
        // Conditional update: a recovery code works exactly once, even if used twice at the same moment.
        return this.d.mfa.markRecoveryCodeUsed(tx, row.id, this.d.clock.now());
      }
    }
    return false;
  }
}
