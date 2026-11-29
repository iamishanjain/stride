import type { Tx } from '../../platform/db/unit-of-work';

export interface TotpRecord {
  readonly userId: string;
  readonly secretEncrypted: string;
  readonly confirmedAt: Date | null;
  readonly lastUsedStep: number | null;
}

export interface RecoveryCodeRecord {
  readonly id: string;
  readonly codeHash: string;
}

/** TOTP secrets (encrypted) and recovery codes (hashed). */
export class MfaRepository {
  async getTotp(tx: Tx, userId: string): Promise<TotpRecord | null> {
    const row = await tx.mfaTotp.findUnique({ where: { userId } });
    if (!row) return null;
    return {
      userId: row.userId,
      secretEncrypted: row.secretEncrypted,
      confirmedAt: row.confirmedAt,
      lastUsedStep: row.lastUsedStep === null ? null : Number(row.lastUsedStep),
    };
  }

  /** Starts (or restarts) enrolment. An already-confirmed secret is never replaced here. */
  async savePendingTotp(tx: Tx, userId: string, secretEncrypted: string): Promise<boolean> {
    const existing = await tx.mfaTotp.findUnique({
      where: { userId },
      select: { confirmedAt: true },
    });
    if (existing?.confirmedAt) return false;
    await tx.mfaTotp.upsert({
      where: { userId },
      create: { userId, secretEncrypted },
      update: { secretEncrypted, lastUsedStep: null },
    });
    return true;
  }

  async confirmTotp(tx: Tx, userId: string, at: Date, step: number): Promise<void> {
    await tx.mfaTotp.updateMany({
      where: { userId, confirmedAt: null },
      data: { confirmedAt: at, lastUsedStep: BigInt(step) },
    });
  }

  /** Records the step only if it is newer than the last one. Atomic, so a code is accepted once even under a race. */
  async advanceStep(tx: Tx, userId: string, step: number): Promise<boolean> {
    const { count } = await tx.mfaTotp.updateMany({
      where: { userId, OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: BigInt(step) } }] },
      data: { lastUsedStep: BigInt(step) },
    });
    return count === 1;
  }

  async replaceRecoveryCodes(
    tx: Tx,
    userId: string,
    rows: { id: string; codeHash: string }[],
  ): Promise<void> {
    await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
    await tx.mfaRecoveryCode.createMany({ data: rows.map((row) => ({ ...row, userId })) });
  }

  async listUnusedRecoveryCodes(tx: Tx, userId: string): Promise<RecoveryCodeRecord[]> {
    return tx.mfaRecoveryCode.findMany({
      where: { userId, usedAt: null },
      select: { id: true, codeHash: true },
    });
  }

  async markRecoveryCodeUsed(tx: Tx, id: string, at: Date): Promise<boolean> {
    const { count } = await tx.mfaRecoveryCode.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: at },
    });
    return count === 1;
  }
}
