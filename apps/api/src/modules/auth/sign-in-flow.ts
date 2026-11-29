import type { Tx } from '../../platform/db/unit-of-work';
import { newId } from '../../platform/id';
import type { TokenService } from '../../platform/security/token-service';
import type { UserRecord, UsersRepository } from '../users/users.repository';
import type { AccountService } from './account.service';
import { isPrivileged, type RequestContext, type SignInResult } from './auth.types';
import type { MfaRepository } from './mfa.repository';
import type { SessionService } from './session.service';

/**
 * The shared last step of every sign-in method (password, Google, Apple, second factor).
 * The first factor proves who you are; this decides whether a second factor is still needed, and if not, starts the session.
 * Any account with a confirmed authenticator must pass it, whatever method it signed in with. Privileged accounts must have one.
 */
export class SignInFlow {
  constructor(
    private readonly users: UsersRepository,
    private readonly mfa: MfaRepository,
    private readonly sessions: SessionService,
    private readonly tokens: TokenService,
    private readonly account: AccountService,
  ) {}

  async complete(
    tx: Tx,
    user: UserRecord,
    amr: readonly string[],
    context: RequestContext,
  ): Promise<SignInResult> {
    const totp = await this.mfa.getTotp(tx, user.id);
    if (totp?.confirmedAt) {
      return this.challenge(user, amr, context, 'mfa_required', 'mfa_challenge');
    }
    if (user.mfaRequired || isPrivileged(user.role) || context.client === 'admin') {
      return this.challenge(user, amr, context, 'mfa_enrollment_required', 'mfa_enroll');
    }
    return this.issue(tx, user, amr, context);
  }

  /** Starts the session and returns tokens. Call directly only once every required factor has passed. */
  async issue(
    tx: Tx,
    user: UserRecord,
    amr: readonly string[],
    context: RequestContext,
    recoveryCodes?: string[],
  ): Promise<SignInResult> {
    const deviceId = context.device
      ? await this.users.upsertDevice(tx, {
          id: newId(),
          userId: user.id,
          platform: context.device.platform,
          ...(context.device.appVersion ? { appVersion: context.device.appVersion } : {}),
          ...(context.device.osVersion ? { osVersion: context.device.osVersion } : {}),
        })
      : null;
    await this.users.touchLastSeen(tx, user.id, new Date());
    const tokens = await this.sessions.start(tx, user, amr, context, deviceId);
    const me = await this.account.buildMe(tx, user);
    return { kind: 'tokens', tokens, me, ...(recoveryCodes ? { recoveryCodes } : {}) };
  }

  private async challenge(
    user: UserRecord,
    amr: readonly string[],
    context: RequestContext,
    status: 'mfa_required' | 'mfa_enrollment_required',
    purpose: 'mfa_challenge' | 'mfa_enroll',
  ): Promise<SignInResult> {
    const challengeToken = await this.tokens.signChallenge({
      userId: user.id,
      purpose,
      client: context.client,
      amr,
    });
    return {
      kind: 'challenge',
      status,
      challengeToken,
      expiresIn: this.tokens.challengeTtlSeconds,
    };
  }
}
