import type { Tx } from '../../platform/db/unit-of-work';

export type UserRole = 'user' | 'moderator' | 'admin' | 'superadmin';
export type UserStatus = 'active' | 'suspended' | 'pending_deletion' | 'deleted';
export type AuthProviderName = 'google' | 'apple' | 'password';

export interface UserRecord {
  readonly id: string;
  readonly displayName: string;
  readonly username: string | null;
  readonly role: UserRole;
  readonly status: UserStatus;
  readonly mfaRequired: boolean;
  readonly ageConfirmedAt: Date | null;
  readonly createdAt: Date;
}

export interface IdentityRecord {
  readonly id: string;
  readonly userId: string;
  readonly provider: AuthProviderName;
  readonly providerSubject: string;
  readonly email: string | null;
  readonly emailNormalized: string | null;
  readonly emailVerifiedAt: Date | null;
}

export interface CredentialRecord {
  readonly userId: string;
  readonly passwordHash: string;
  readonly failedAttempts: number;
  readonly lockedUntil: Date | null;
}

export interface NewUser {
  readonly id: string;
  readonly displayName: string;
  readonly locale?: string;
  readonly ageConfirmedAt?: Date | null;
  readonly role?: UserRole;
  readonly mfaRequired?: boolean;
}

export interface NewIdentity {
  readonly id: string;
  readonly userId: string;
  readonly provider: AuthProviderName;
  readonly providerSubject: string;
  readonly email: string | null;
  readonly emailNormalized: string | null;
  readonly emailVerifiedAt: Date | null;
}

const userSelect = {
  id: true,
  displayName: true,
  username: true,
  role: true,
  status: true,
  mfaRequired: true,
  ageConfirmedAt: true,
  createdAt: true,
} as const;

const identitySelect = {
  id: true,
  userId: true,
  provider: true,
  providerSubject: true,
  email: true,
  emailNormalized: true,
  emailVerifiedAt: true,
} as const;

/** Persistence for users, their sign-in identities and password credentials. No business rules live here. */
export class UsersRepository {
  async create(tx: Tx, user: NewUser): Promise<UserRecord> {
    return tx.user.create({
      data: {
        id: user.id,
        displayName: user.displayName,
        locale: user.locale ?? 'en',
        ageConfirmedAt: user.ageConfirmedAt ?? null,
        role: user.role ?? 'user',
        mfaRequired: user.mfaRequired ?? false,
      },
      select: userSelect,
    });
  }

  async findById(tx: Tx, id: string): Promise<UserRecord | null> {
    return tx.user.findUnique({ where: { id }, select: userSelect });
  }

  async touchLastSeen(tx: Tx, id: string, at: Date): Promise<void> {
    await tx.user.updateMany({ where: { id }, data: { lastSeenAt: at } });
  }

  async confirmAge(tx: Tx, id: string, at: Date): Promise<void> {
    await tx.user.updateMany({ where: { id, ageConfirmedAt: null }, data: { ageConfirmedAt: at } });
  }

  async setMfaRequired(tx: Tx, id: string, required: boolean): Promise<void> {
    await tx.user.updateMany({ where: { id }, data: { mfaRequired: required } });
  }

  async findIdentity(
    tx: Tx,
    provider: AuthProviderName,
    providerSubject: string,
  ): Promise<IdentityRecord | null> {
    return tx.authIdentity.findUnique({
      where: { provider_providerSubject: { provider, providerSubject } },
      select: identitySelect,
    });
  }

  async createIdentity(tx: Tx, identity: NewIdentity): Promise<IdentityRecord> {
    return tx.authIdentity.create({ data: identity, select: identitySelect });
  }

  async verifyEmail(tx: Tx, userId: string, at: Date): Promise<void> {
    await tx.authIdentity.updateMany({
      where: { userId, provider: 'password', emailVerifiedAt: null },
      data: { emailVerifiedAt: at },
    });
  }

  async listIdentities(tx: Tx, userId: string): Promise<IdentityRecord[]> {
    return tx.authIdentity.findMany({
      where: { userId },
      select: identitySelect,
      orderBy: { createdAt: 'asc' },
    });
  }

  async findPasswordIdentityByUser(tx: Tx, userId: string): Promise<IdentityRecord | null> {
    return tx.authIdentity.findFirst({
      where: { userId, provider: 'password' },
      select: identitySelect,
    });
  }

  async getCredential(tx: Tx, userId: string): Promise<CredentialRecord | null> {
    return tx.passwordCredential.findUnique({
      where: { userId },
      select: { userId: true, passwordHash: true, failedAttempts: true, lockedUntil: true },
    });
  }

  async createCredential(tx: Tx, userId: string, passwordHash: string): Promise<void> {
    await tx.passwordCredential.create({ data: { userId, passwordHash } });
  }

  /** Replaces the hash and clears any lockout: used after a reset and after a transparent re-hash. */
  async setPasswordHash(tx: Tx, userId: string, passwordHash: string): Promise<void> {
    await tx.passwordCredential.updateMany({
      where: { userId },
      data: { passwordHash, failedAttempts: 0, lockedUntil: null, mustChange: false },
    });
  }

  /** Counts the failure in the database (atomic) and returns the new total, so concurrent guesses cannot dodge the counter. */
  async recordFailedAttempt(tx: Tx, userId: string): Promise<number> {
    const updated = await tx.passwordCredential.update({
      where: { userId },
      data: { failedAttempts: { increment: 1 } },
      select: { failedAttempts: true },
    });
    return updated.failedAttempts;
  }

  /**
   * Same statement as `recordFailedAttempt`, aimed at a key that matches nothing. Used for unknown accounts so a failed
   * login costs the database the same work whether or not the account exists (timing equalisation).
   */
  async recordFailedAttemptNoop(tx: Tx): Promise<void> {
    await tx.passwordCredential.updateMany({
      where: { userId: '00000000-0000-0000-0000-000000000000' },
      data: { failedAttempts: { increment: 1 } },
    });
  }

  async lockUntil(tx: Tx, userId: string, until: Date): Promise<void> {
    await tx.passwordCredential.updateMany({ where: { userId }, data: { lockedUntil: until } });
  }

  async clearFailures(tx: Tx, userId: string): Promise<void> {
    await tx.passwordCredential.updateMany({
      where: { userId },
      data: { failedAttempts: 0, lockedUntil: null },
    });
  }

  async recordConsent(
    tx: Tx,
    input: { id: string; userId: string; kind: string; version: string },
  ): Promise<void> {
    await tx.consent.create({ data: input });
  }

  async upsertDevice(
    tx: Tx,
    input: {
      id: string;
      userId: string;
      platform: string;
      appVersion?: string;
      osVersion?: string;
    },
  ): Promise<string> {
    const existing = await tx.device.findFirst({
      where: { userId: input.userId, platform: input.platform },
      select: { id: true },
    });
    if (existing) {
      await tx.device.updateMany({
        where: { id: existing.id, userId: input.userId },
        data: {
          lastSeenAt: new Date(),
          appVersion: input.appVersion ?? null,
          osVersion: input.osVersion ?? null,
        },
      });
      return existing.id;
    }
    await tx.device.create({
      data: {
        id: input.id,
        userId: input.userId,
        platform: input.platform,
        appVersion: input.appVersion ?? null,
        osVersion: input.osVersion ?? null,
      },
    });
    return input.id;
  }
}
