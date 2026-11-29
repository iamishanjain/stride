import { newId } from '../../platform/id';
import type { Tx, UnitOfWork } from '../../platform/db/unit-of-work';
import { asSystem } from '../../platform/db/unit-of-work';
import { UnauthorizedError } from '../../platform/errors/app-error';
import { hashToken, newRefreshToken } from '../../platform/security/refresh-token';
import type { TokenService } from '../../platform/security/token-service';
import type { Clock } from '../../platform/time/clock';
import type { AuditService } from '../audit/audit.service';
import type { UserRecord, UsersRepository } from '../users/users.repository';
import { isPrivileged, type IssuedTokens, type RequestContext } from './auth.types';
import type { SessionsRepository } from './sessions.repository';

export interface SessionSettings {
  readonly refreshTtlDays: number;
  readonly sessionMaxDays: number;
  readonly adminSessionHours: number;
}

const DAY_MS = 86_400_000;

/**
 * Creates, rotates and revokes sessions.
 *
 * Refresh tokens are opaque and single-use. Each refresh spends the presented token and issues the next one in the same
 * "family". Presenting an already-spent token means it was copied, so the whole family is revoked (reuse detection).
 * A family also has an absolute end that refreshing can never extend (shorter for privileged accounts).
 */
export class SessionService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly sessions: SessionsRepository,
    private readonly users: UsersRepository,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly settings: SessionSettings,
  ) {}

  /** Starts a new session family after a completed sign-in. */
  async start(
    tx: Tx,
    user: UserRecord,
    amr: readonly string[],
    context: RequestContext,
    deviceId: string | null,
  ): Promise<IssuedTokens> {
    const now = this.clock.now();
    const lifetimeMs =
      isPrivileged(user.role) || context.client === 'admin'
        ? this.settings.adminSessionHours * 3_600_000
        : this.settings.sessionMaxDays * DAY_MS;
    return this.insert(tx, {
      user,
      familyId: newId(),
      familyExpiresAt: new Date(now.getTime() + lifetimeMs),
      amr,
      context,
      deviceId,
      rotatedFrom: null,
    });
  }

  /**
   * Spends a refresh token and returns the next pair. Every failure is the same 401 to the caller; the reason is only
   * in the audit log. A reuse revokes the family, and that revocation is committed before the error is raised.
   */
  async refresh(
    refreshToken: string,
    source: 'body' | 'cookie',
    context: RequestContext,
  ): Promise<IssuedTokens> {
    const outcome = await this.uow.run(asSystem, async (tx) => {
      const now = this.clock.now();
      const row = await this.sessions.findByRefreshHash(tx, hashToken(refreshToken));
      if (!row) return { ok: false as const, why: 'unknown' };

      const reuse = row.rotatedAt !== null || row.revokedAt !== null;
      if (reuse) {
        await this.sessions.revokeFamily(tx, row.familyId, 'reuse_detected', now);
        await this.audit.record(
          tx,
          {
            actorUserId: row.userId,
            action: 'session.reuse_detected',
            entity: 'session',
            entityId: row.familyId,
          },
          context,
        );
        return { ok: false as const, why: 'reuse' };
      }
      if (row.expiresAt <= now || row.familyExpiresAt <= now)
        return { ok: false as const, why: 'expired' };
      // A token is only good where it was issued: mobile tokens travel in the body, web tokens in the HttpOnly cookie.
      if ((source === 'body') !== (row.client === 'mobile'))
        return { ok: false as const, why: 'client_mismatch' };

      const user = await this.users.findById(tx, row.userId);
      if (user?.status !== 'active') {
        await this.sessions.revokeFamily(tx, row.familyId, 'account_inactive', now);
        return { ok: false as const, why: 'inactive' };
      }
      // Atomic: if a concurrent request already spent this token, exactly one of them wins; the loser is a reuse.
      if (!(await this.sessions.markRotated(tx, row.id, now))) {
        await this.sessions.revokeFamily(tx, row.familyId, 'reuse_detected', now);
        await this.audit.record(
          tx,
          {
            actorUserId: row.userId,
            action: 'session.reuse_detected',
            entity: 'session',
            entityId: row.familyId,
          },
          context,
        );
        return { ok: false as const, why: 'reuse' };
      }
      const issued = await this.insert(tx, {
        user,
        familyId: row.familyId,
        familyExpiresAt: row.familyExpiresAt,
        amr: row.amr,
        context: { ...context, client: row.client },
        deviceId: null,
        rotatedFrom: row.id,
      });
      return { ok: true as const, issued };
    });
    if (!outcome.ok) throw new UnauthorizedError('Your session has ended. Sign in again.');
    return outcome.issued;
  }

  /** Ends the session that owns this refresh token. Unknown tokens are ignored: logging out twice is fine. */
  async logoutWithRefreshToken(refreshToken: string, context: RequestContext): Promise<void> {
    await this.uow.run(asSystem, async (tx) => {
      const row = await this.sessions.findByRefreshHash(tx, hashToken(refreshToken));
      if (!row) return;
      await this.sessions.revokeFamily(tx, row.familyId, 'logout', this.clock.now());
      await this.audit.record(
        tx,
        {
          actorUserId: row.userId,
          action: 'session.logout',
          entity: 'session',
          entityId: row.familyId,
        },
        context,
      );
    });
  }

  async logoutAll(userId: string, context: RequestContext, reason = 'logout_all'): Promise<void> {
    await this.uow.run(asSystem, async (tx) => {
      const count = await this.sessions.revokeAllForUser(tx, userId, reason, this.clock.now());
      await this.audit.record(
        tx,
        {
          actorUserId: userId,
          action: 'session.logout_all',
          entity: 'user',
          entityId: userId,
          metadata: { revoked: count },
        },
        context,
      );
    });
  }

  private async insert(
    tx: Tx,
    input: {
      user: UserRecord;
      familyId: string;
      familyExpiresAt: Date;
      amr: readonly string[];
      context: RequestContext;
      deviceId: string | null;
      rotatedFrom: string | null;
    },
  ): Promise<IssuedTokens> {
    const now = this.clock.now();
    const id = newId();
    const refresh = newRefreshToken();
    const expiresAt = new Date(
      Math.min(
        now.getTime() + this.settings.refreshTtlDays * DAY_MS,
        input.familyExpiresAt.getTime(),
      ),
    );
    await this.sessions.create(tx, {
      id,
      userId: input.user.id,
      familyId: input.familyId,
      deviceId: input.deviceId,
      client: input.context.client,
      refreshTokenHash: refresh.hash,
      rotatedFrom: input.rotatedFrom,
      familyExpiresAt: input.familyExpiresAt,
      expiresAt,
      amr: [...input.amr],
      ipHash: this.audit.hashIp(input.context.ip),
      userAgent: input.context.userAgent ? input.context.userAgent.slice(0, 256) : null,
    });
    const accessToken = await this.tokens.signAccess({
      userId: input.user.id,
      sessionId: id,
      client: input.context.client,
      amr: input.amr,
    });
    return {
      accessToken,
      refreshToken: refresh.token,
      expiresIn: this.tokens.accessTtlSeconds,
      sessionId: id,
      userId: input.user.id,
      client: input.context.client,
    };
  }
}
