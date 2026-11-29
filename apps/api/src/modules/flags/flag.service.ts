import type { AdminFlag, FlagRules, FlagsResponse } from '@stride/contracts';
import type { Clock } from '../../platform/time/clock';
import { asAnonymous, asSystem, type UnitOfWork } from '../../platform/db/unit-of-work';
import { NotFoundError } from '../../platform/errors/app-error';
import type { AuditContext, AuditService } from '../audit/audit.service';
import { evaluateFlag, type FlagContext, type StoredRules } from './flag.evaluator';
import { FLAG_NAMES, FLAGS, isFlagName, type FlagName } from './flag.registry';
import type { FlagRow, FlagsRepository } from './flags.repository';

/** The one way code asks "is this feature on for this caller?". */
export interface FlagReader {
  isEnabled(name: FlagName, ctx: FlagContext): Promise<boolean>;
}

export class FlagService implements FlagReader {
  private cache: { rows: Map<string, FlagRow>; loadedAt: number } | null = null;

  constructor(
    private readonly uow: UnitOfWork,
    private readonly repository: FlagsRepository,
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly cacheSeconds: number,
  ) {}

  async isEnabled(name: FlagName, ctx: FlagContext): Promise<boolean> {
    if (!isFlagName(name)) return false; // unknown keys are always off
    const rows = await this.rows();
    return evaluateFlag(FLAGS[name], name, rows.get(name) ?? null, ctx);
  }

  /** Only the flags marked `exposeToClients`, already decided for this caller. */
  async forClient(ctx: FlagContext): Promise<FlagsResponse> {
    const rows = await this.rows();
    const flags: Record<string, boolean> = {};
    for (const name of FLAG_NAMES) {
      if (!FLAGS[name].exposeToClients) continue;
      flags[name] = evaluateFlag(FLAGS[name], name, rows.get(name) ?? null, ctx);
    }
    return { flags, evaluatedAt: this.clock.now().toISOString() };
  }

  async listForAdmin(): Promise<AdminFlag[]> {
    const rows = await this.rows(true);
    return FLAG_NAMES.map((name) => {
      const row = rows.get(name);
      const definition = FLAGS[name];
      return {
        key: name,
        description: definition.description,
        kind: definition.kind,
        owner: definition.owner,
        exposeToClients: definition.exposeToClients,
        defaultEnabled: definition.defaultEnabled,
        rules: row ? toRules(row) : null,
        updatedAt: row ? row.updatedAt.toISOString() : null,
      };
    });
  }

  async update(
    key: string,
    rules: FlagRules,
    actor: { userId: string; role: string },
    reason: string,
    context: AuditContext,
  ): Promise<void> {
    if (!isFlagName(key)) throw new NotFoundError('Unknown flag.');
    const now = this.clock.now();
    await this.uow.run(asSystem, async (tx) => {
      await this.repository.upsert(tx, key, rules, actor.userId, now);
      await this.audit.record(
        tx,
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'flag.update',
          entity: 'feature_flag',
          entityId: key,
          reason,
          metadata: { enabled: rules.enabled, rolloutPercent: rules.rolloutPercent },
        },
        context,
      );
    });
    this.cache = null; // this instance sees the change immediately; others within `cacheSeconds`
  }

  private async rows(fresh = false): Promise<Map<string, FlagRow>> {
    const nowMs = this.clock.now().getTime();
    if (!fresh && this.cache && nowMs - this.cache.loadedAt < this.cacheSeconds * 1000)
      return this.cache.rows;
    const list = await this.uow.run(asAnonymous, (tx) => this.repository.list(tx));
    const rows = new Map(list.map((row) => [row.key, row]));
    this.cache = { rows, loadedAt: nowMs };
    return rows;
  }
}

function toRules(row: FlagRow): FlagRules {
  return {
    enabled: row.enabled,
    rolloutPercent: row.rolloutPercent,
    allowClients: row.allowClients as FlagRules['allowClients'],
    allowPlatforms: row.allowPlatforms as FlagRules['allowPlatforms'],
    allowRoles: row.allowRoles as FlagRules['allowRoles'],
    minAppVersion: row.minAppVersion,
    allowUserIds: [...row.allowUserIds],
    denyUserIds: [...row.denyUserIds],
    note: row.note,
  };
}

export type { StoredRules };
