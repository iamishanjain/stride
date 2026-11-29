import type { NonceResponse, ProviderSignInRequest } from '@stride/contracts';
import { isUniqueViolation } from '../../platform/db/errors';
import { asSystem, type UnitOfWork } from '../../platform/db/unit-of-work';
import {
  AgeConfirmationRequiredError,
  ConflictError,
  InvalidCredentialsError,
} from '../../platform/errors/app-error';
import { newId } from '../../platform/id';
import type { ProviderVerifier } from '../../platform/identity/provider-verifier';
import { randomToken, safeEqual, sha256Hex } from '../../platform/security/crypto';
import type { Clock } from '../../platform/time/clock';
import type { AuditService } from '../audit/audit.service';
import type { UsersRepository } from '../users/users.repository';
import { AGE_CONSENT } from './password-auth.service';
import type { AuthTokensRepository } from './auth-tokens.repository';
import type { RequestContext, SignInResult } from './auth.types';
import type { SignInFlow } from './sign-in-flow';

export type ProviderName = 'google' | 'apple';

export interface ProviderAuthDeps {
  readonly uow: UnitOfWork;
  readonly users: UsersRepository;
  readonly tokensRepo: AuthTokensRepository;
  readonly verifiers: Record<ProviderName, ProviderVerifier>;
  readonly flow: SignInFlow;
  readonly audit: AuditService;
  readonly clock: Clock;
  readonly nonceTtlSeconds: number;
}

/**
 * Sign in with Google or Apple.
 *
 * The app first asks us for a nonce and passes it to the provider; the ID token that comes back must carry it. We store
 * only its hash and burn it on use, so a captured token cannot be replayed. Accounts are keyed by the provider's stable
 * `sub`, never by email, and a provider account is never silently merged into an existing password account: an attacker
 * who controls a matching email at some provider must not be able to take over someone else's account.
 */
export class ProviderAuthService {
  constructor(private readonly d: ProviderAuthDeps) {}

  async issueNonce(): Promise<NonceResponse> {
    const nonce = randomToken(24);
    const expiresAt = new Date(this.d.clock.now().getTime() + this.d.nonceTtlSeconds * 1000);
    await this.d.uow.run(asSystem, (tx) =>
      this.d.tokensRepo.createNonce(tx, sha256Hex(nonce), expiresAt),
    );
    return { nonce, expiresIn: this.d.nonceTtlSeconds };
  }

  async signIn(
    provider: ProviderName,
    input: ProviderSignInRequest,
    context: RequestContext,
  ): Promise<SignInResult> {
    // Providers sign people in to the apps; the admin console uses password + authenticator only.
    if (context.client === 'admin') throw new InvalidCredentialsError('Sign-in failed.');

    const claims = await this.d.verifiers[provider].verify(input.idToken);
    // Apple's SDK may hash the nonce before embedding it; accept the raw value or its SHA-256.
    const nonceOk =
      claims?.nonce !== undefined &&
      (safeEqual(claims.nonce, input.nonce) || safeEqual(claims.nonce, sha256Hex(input.nonce)));
    if (!claims || !nonceOk) throw new InvalidCredentialsError('Sign-in failed.');

    const now = this.d.clock.now();
    try {
      return await this.d.uow.run(asSystem, async (tx) => {
        const existing = await this.d.users.findIdentity(tx, provider, claims.subject);
        // New accounts need the 18+ confirmation. Raising here rolls back, so the nonce is NOT burnt and the app can retry.
        if (!existing && input.ageConfirmed18 !== true)
          throw new AgeConfirmationRequiredError(
            'Confirm that you are 18 or older to create an account.',
          );
        if (!(await this.d.tokensRepo.consumeNonce(tx, sha256Hex(input.nonce), now)))
          throw new InvalidCredentialsError('Sign-in failed.');

        let user = existing ? await this.d.users.findById(tx, existing.userId) : null;
        if (!existing) {
          const userId = newId();
          const fallbackName = claims.email?.split('@')[0] ?? 'Runner';
          user = await this.d.users.create(tx, {
            id: userId,
            displayName:
              (input.displayName ?? claims.name ?? fallbackName).trim().slice(0, 80) || 'Runner',
            ageConfirmedAt: now,
          });
          await this.d.users.createIdentity(tx, {
            id: newId(),
            userId,
            provider,
            providerSubject: claims.subject,
            email: claims.email,
            emailNormalized: claims.email ? claims.email.trim().toLowerCase() : null,
            emailVerifiedAt: claims.emailVerified ? now : null,
          });
          await this.d.users.recordConsent(tx, { id: newId(), userId, ...AGE_CONSENT });
          await this.d.audit.record(
            tx,
            {
              actorUserId: userId,
              action: 'auth.register',
              entity: 'user',
              entityId: userId,
              metadata: { method: provider },
            },
            context,
          );
        }
        if (user?.status !== 'active') throw new InvalidCredentialsError('Sign-in failed.');
        await this.d.audit.record(
          tx,
          {
            actorUserId: user.id,
            action: 'auth.login',
            entity: 'user',
            entityId: user.id,
            metadata: { method: provider },
          },
          context,
        );
        return this.d.flow.complete(tx, user, [provider], context);
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictError('Please try again.'); // two first sign-ins raced
      throw error;
    }
  }
}
