import type { Tx } from '../../platform/db/unit-of-work';

export type ClientName = 'mobile' | 'dashboard' | 'admin';

export interface SessionRecord {
  readonly id: string;
  readonly userId: string;
  readonly familyId: string;
  readonly client: ClientName;
  readonly rotatedAt: Date | null;
  readonly familyExpiresAt: Date;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
  readonly amr: string[];
}

export interface NewSession {
  readonly id: string;
  readonly userId: string;
  readonly familyId: string;
  readonly deviceId: string | null;
  readonly client: ClientName;
  readonly refreshTokenHash: string;
  readonly rotatedFrom: string | null;
  readonly familyExpiresAt: Date;
  readonly expiresAt: Date;
  readonly amr: string[];
  readonly ipHash: string | null;
  readonly userAgent: string | null;
}

const select = {
  id: true,
  userId: true,
  familyId: true,
  client: true,
  rotatedAt: true,
  familyExpiresAt: true,
  expiresAt: true,
  revokedAt: true,
  amr: true,
} as const;

/** One row per refresh-token generation; a family (all generations of one login) is the user-visible session. */
export class SessionsRepository {
  async create(tx: Tx, session: NewSession): Promise<void> {
    await tx.session.create({ data: session });
  }

  async findById(tx: Tx, id: string): Promise<SessionRecord | null> {
    return tx.session.findUnique({ where: { id }, select });
  }

  async findByRefreshHash(tx: Tx, refreshTokenHash: string): Promise<SessionRecord | null> {
    return tx.session.findUnique({ where: { refreshTokenHash }, select });
  }

  /**
   * Marks a generation as spent. Conditional, so when two requests present the same token at once exactly one wins;
   * the other gets `false` and is treated as token reuse.
   */
  async markRotated(tx: Tx, id: string, at: Date): Promise<boolean> {
    const { count } = await tx.session.updateMany({
      where: { id, rotatedAt: null, revokedAt: null },
      data: { rotatedAt: at },
    });
    return count === 1;
  }

  async revokeFamily(tx: Tx, familyId: string, reason: string, at: Date): Promise<void> {
    await tx.session.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: at, revokedReason: reason },
    });
  }

  async revokeAllForUser(tx: Tx, userId: string, reason: string, at: Date): Promise<number> {
    const { count } = await tx.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: at, revokedReason: reason },
    });
    return count;
  }

  /** A session is active while its family is not revoked or past its absolute end and has a live, unspent generation. */
  async isActive(tx: Tx, sessionId: string, userId: string, now: Date): Promise<boolean> {
    const row = await tx.session.findFirst({
      where: { id: sessionId, userId },
      select: { familyId: true, revokedAt: true, familyExpiresAt: true },
    });
    if (!row) return false;
    if (row.revokedAt !== null || row.familyExpiresAt <= now) return false;
    const live = await tx.session.count({
      where: { familyId: row.familyId, rotatedAt: null, revokedAt: null, expiresAt: { gt: now } },
    });
    return live > 0;
  }

  async deleteExpired(tx: Tx, before: Date): Promise<number> {
    const { count } = await tx.session.deleteMany({ where: { familyExpiresAt: { lt: before } } });
    return count;
  }
}
