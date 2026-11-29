import type { RequestHandler } from 'express';
import type { Role } from '@stride/contracts';
import { asUser, type UnitOfWork } from '../../platform/db/unit-of-work';
import {
  ForbiddenError,
  MfaRequiredError,
  UnauthorizedError,
} from '../../platform/errors/app-error';
import { getPrincipal, type Principal } from '../../platform/http/principal';
import type { TokenService } from '../../platform/security/token-service';
import type { Clock } from '../../platform/time/clock';
import type { UsersRepository } from '../users/users.repository';
import type { SessionsRepository } from './sessions.repository';

export interface AuthenticateDeps {
  readonly tokens: TokenService;
  readonly uow: UnitOfWork;
  readonly users: UsersRepository;
  readonly sessions: SessionsRepository;
  readonly clock: Clock;
}

const BEARER = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/;

/**
 * Turns a bearer token into a verified Principal. A valid signature is necessary but not sufficient: on every request
 * the account (must still be active), the role (changes apply at once) and the session (must not be revoked or reused)
 * are read from the database. A stolen or stale token therefore dies when its session is revoked, not 10 minutes later.
 */
export function createAuthenticator(deps: AuthenticateDeps): {
  required: RequestHandler;
  optional: RequestHandler;
} {
  const resolve = async (header: string | undefined): Promise<Principal | null> => {
    const match = header ? BEARER.exec(header) : null;
    if (!match?.[1]) return null;
    const claims = await deps.tokens.verifyAccess(match[1]);
    if (!claims) return null;
    const now = deps.clock.now();
    return deps.uow.run(asUser(claims.userId), async (tx) => {
      const user = await deps.users.findById(tx, claims.userId);
      if (user?.status !== 'active') return null;
      if (!(await deps.sessions.isActive(tx, claims.sessionId, claims.userId, now))) return null;
      return {
        userId: user.id,
        sessionId: claims.sessionId,
        role: user.role,
        client: claims.client,
        amr: claims.amr,
      };
    });
  };

  return {
    required: async (req, res, next) => {
      const principal = await resolve(req.get('authorization'));
      if (!principal) {
        res.setHeader('WWW-Authenticate', 'Bearer');
        throw new UnauthorizedError('Sign in to continue.');
      }
      res.locals.principal = principal;
      next();
    },
    // For public endpoints that personalise when a caller is signed in. A bad token just means "anonymous".
    optional: async (req, res, next) => {
      const principal = await resolve(req.get('authorization')).catch(() => null);
      if (principal) res.locals.principal = principal;
      next();
    },
  };
}

export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (_req, res, next) => {
    const principal = getPrincipal(res);
    if (!principal) throw new UnauthorizedError('Sign in to continue.');
    if (!roles.includes(principal.role))
      throw new ForbiddenError('You do not have access to this.');
    next();
  };

/** The session must have passed a second factor. Used on every admin route. */
export const requireMfa: RequestHandler = (_req, res, next) => {
  const principal = getPrincipal(res);
  if (!principal) throw new UnauthorizedError('Sign in to continue.');
  if (!principal.amr.includes('mfa'))
    throw new MfaRequiredError('Verify with your authenticator app to continue.');
  next();
};
