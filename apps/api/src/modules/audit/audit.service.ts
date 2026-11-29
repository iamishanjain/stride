import { hmacHex } from '../../platform/security/crypto';
import type { Tx } from '../../platform/db/unit-of-work';
import { newId } from '../../platform/id';
import type { AuditRepository } from './audit.repository';

export interface AuditContext {
  readonly ip?: string | undefined;
  readonly userAgent?: string | undefined;
}

export interface AuditEvent {
  readonly actorUserId?: string | null;
  readonly actorRole?: string | null;
  readonly action: string;
  readonly entity: string;
  readonly entityId?: string | null;
  readonly reason?: string | null;
  /** Never put tokens, passwords, coordinates or email addresses here. */
  readonly metadata?: Record<string, string | number | boolean | null> | null;
}

/** Writes the security audit trail. IP addresses are stored only as a keyed hash. */
export class AuditService {
  constructor(
    private readonly repository: AuditRepository,
    private readonly ipHashSalt: string,
  ) {}

  async record(tx: Tx, event: AuditEvent, context: AuditContext = {}): Promise<void> {
    await this.repository.append(tx, {
      id: newId(),
      actorUserId: event.actorUserId ?? null,
      actorRole: event.actorRole ?? null,
      action: event.action,
      entity: event.entity,
      entityId: event.entityId ?? null,
      ipHash: context.ip ? hmacHex(this.ipHashSalt, context.ip) : null,
      userAgent: context.userAgent ? context.userAgent.slice(0, 256) : null,
      reason: event.reason ? event.reason.slice(0, 500) : null,
      metadata: event.metadata ?? null,
    });
  }

  hashIp(ip: string | undefined): string | null {
    return ip ? hmacHex(this.ipHashSalt, ip) : null;
  }
}
