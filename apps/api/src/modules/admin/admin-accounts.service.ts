import { isUniqueViolation } from '../../platform/db/errors';
import { asSystem, type UnitOfWork } from '../../platform/db/unit-of-work';
import { ConflictError } from '../../platform/errors/app-error';
import { newId } from '../../platform/id';
import type { PasswordHasher } from '../../platform/security/password-hasher';
import { checkPasswordStrength } from '../../platform/security/password-policy';
import type { Clock } from '../../platform/time/clock';
import type { AuditService } from '../audit/audit.service';
import { normalizeEmail } from '../auth/password-auth.service';
import type { UsersRepository } from '../users/users.repository';

export type StaffRole = 'moderator' | 'admin' | 'superadmin';

/**
 * Creates staff accounts. There is deliberately no HTTP endpoint for this: the first admin, and every later one,
 * is made by an operator with database access running `npm run admin:create`. Staff accounts always require an
 * authenticator (`mfaRequired`) and sign in only through the admin console.
 */
export class AdminAccountsService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly users: UsersRepository,
    private readonly hasher: PasswordHasher,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  async create(input: {
    email: string;
    displayName: string;
    role: StaffRole;
    password: string;
  }): Promise<{ userId: string }> {
    const email = normalizeEmail(input.email);
    const strength = checkPasswordStrength(input.password, {
      email,
      displayName: input.displayName,
    });
    if (!strength.ok) throw new Error(strength.message);
    const passwordHash = await this.hasher.hash(input.password);
    const now = this.clock.now();
    try {
      return await this.uow.run(asSystem, async (tx) => {
        if (await this.users.findIdentity(tx, 'password', email))
          throw new ConflictError('An account with that email already exists.');
        const userId = newId();
        await this.users.create(tx, {
          id: userId,
          displayName: input.displayName,
          role: input.role,
          mfaRequired: true,
          ageConfirmedAt: now,
        });
        await this.users.createIdentity(tx, {
          id: newId(),
          userId,
          provider: 'password',
          providerSubject: email,
          email: input.email.trim(),
          emailNormalized: email,
          emailVerifiedAt: now,
        });
        await this.users.createCredential(tx, userId, passwordHash);
        await this.audit.record(tx, {
          actorUserId: null,
          action: 'admin.account_created',
          entity: 'user',
          entityId: userId,
          metadata: { role: input.role, via: 'cli' },
        });
        return { userId };
      });
    } catch (error) {
      if (isUniqueViolation(error))
        throw new ConflictError('An account with that email already exists.');
      throw error;
    }
  }
}
