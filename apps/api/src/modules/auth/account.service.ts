import type { Me } from '@stride/contracts';
import { asUser, type Tx, type UnitOfWork } from '../../platform/db/unit-of-work';
import { NotFoundError } from '../../platform/errors/app-error';
import type { UserRecord, UsersRepository } from '../users/users.repository';
import type { MfaRepository } from './mfa.repository';

export class AccountService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly users: UsersRepository,
    private readonly mfa: MfaRepository,
  ) {}

  /** The caller's own account. Runs in the caller's scope, so the database itself only lets it see their rows. */
  async me(userId: string): Promise<Me> {
    return this.uow.run(asUser(userId), async (tx) => {
      const user = await this.users.findById(tx, userId);
      if (!user) throw new NotFoundError();
      return this.buildMe(tx, user);
    });
  }

  async buildMe(tx: Tx, user: UserRecord): Promise<Me> {
    const identities = await this.users.listIdentities(tx, user.id);
    const primary =
      identities.find((identity) => identity.provider === 'password') ??
      identities.find((identity) => identity.email);
    const totp = await this.mfa.getTotp(tx, user.id);
    return {
      id: user.id,
      displayName: user.displayName,
      username: user.username,
      role: user.role,
      email: primary?.email ?? null,
      emailVerified: primary?.emailVerifiedAt !== undefined && primary.emailVerifiedAt !== null,
      mfaEnabled: totp?.confirmedAt !== undefined && totp.confirmedAt !== null,
    };
  }
}
