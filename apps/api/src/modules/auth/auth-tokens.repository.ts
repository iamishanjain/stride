import type { Tx } from '../../platform/db/unit-of-work';

export type EmailTokenPurposeName = 'verify_email' | 'reset_password';

/** One-time artefacts (email links and sign-in nonces). Only SHA-256 hashes are stored; the secret itself is never persisted. */
export class AuthTokensRepository {
  async createEmailToken(
    tx: Tx,
    input: {
      id: string;
      userId: string;
      purpose: EmailTokenPurposeName;
      tokenHash: string;
      expiresAt: Date;
    },
  ): Promise<void> {
    await tx.emailToken.create({ data: input });
  }

  /** Burns the token if it is valid. The update is conditional, so two concurrent uses cannot both succeed. */
  async consumeEmailToken(
    tx: Tx,
    tokenHash: string,
    purpose: EmailTokenPurposeName,
    now: Date,
  ): Promise<{ userId: string } | null> {
    const row = await tx.emailToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, purpose: true },
    });
    if (row?.purpose !== purpose) return null;
    const { count } = await tx.emailToken.updateMany({
      where: { id: row.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    return count === 1 ? { userId: row.userId } : null;
  }

  /** Invalidates every outstanding link of a kind for a user (a new request supersedes the old ones). */
  async invalidateEmailTokens(
    tx: Tx,
    userId: string,
    purpose: EmailTokenPurposeName,
    now: Date,
  ): Promise<void> {
    await tx.emailToken.updateMany({
      where: { userId, purpose, usedAt: null },
      data: { usedAt: now },
    });
  }

  async createNonce(tx: Tx, hash: string, expiresAt: Date): Promise<void> {
    await tx.authNonce.create({ data: { hash, expiresAt } });
  }

  async consumeNonce(tx: Tx, hash: string, now: Date): Promise<boolean> {
    const { count } = await tx.authNonce.updateMany({
      where: { hash, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    return count === 1;
  }

  async deleteExpiredNonces(tx: Tx, before: Date): Promise<number> {
    const { count } = await tx.authNonce.deleteMany({ where: { expiresAt: { lt: before } } });
    return count;
  }
}
