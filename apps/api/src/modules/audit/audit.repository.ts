import type { Tx } from '../../platform/db/unit-of-work';

export interface AuditEntry {
  readonly id: string;
  readonly actorUserId: string | null;
  readonly actorRole: string | null;
  readonly action: string;
  readonly entity: string;
  readonly entityId: string | null;
  readonly ipHash: string | null;
  readonly userAgent: string | null;
  readonly reason: string | null;
  readonly metadata: Record<string, string | number | boolean | null> | null;
}

/** Append-only. There is deliberately no update or delete: the database role cannot do either. */
export class AuditRepository {
  async append(tx: Tx, entry: AuditEntry): Promise<void> {
    // createMany (a plain INSERT) rather than create: INSERT ... RETURNING would need SELECT rights the app role does not have.
    const { metadata, ...columns } = entry;
    await tx.auditLog.createMany({ data: [metadata ? { ...columns, metadata } : columns] });
  }
}
