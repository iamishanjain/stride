import type { Tx } from '../../platform/db/unit-of-work';
import type { StoredRules } from './flag.evaluator';

export interface FlagRow extends StoredRules {
  readonly key: string;
  readonly note: string | null;
  readonly updatedAt: Date;
}

export class FlagsRepository {
  async list(tx: Tx): Promise<FlagRow[]> {
    return tx.featureFlag.findMany();
  }

  async upsert(
    tx: Tx,
    key: string,
    rules: StoredRules & { note: string | null },
    updatedBy: string,
    now: Date,
  ): Promise<void> {
    const data = {
      enabled: rules.enabled,
      rolloutPercent: rules.rolloutPercent,
      allowClients: [...rules.allowClients],
      allowPlatforms: [...rules.allowPlatforms],
      allowRoles: [...rules.allowRoles],
      minAppVersion: rules.minAppVersion,
      allowUserIds: [...rules.allowUserIds],
      denyUserIds: [...rules.denyUserIds],
      note: rules.note,
      updatedBy,
      updatedAt: now,
    };
    await tx.featureFlag.upsert({ where: { key }, create: { key, ...data }, update: data });
  }
}
