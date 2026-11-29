import type { Prisma } from './generated/client';

/** A database transaction. Repositories take one as their first argument; services only pass it along. */
export type Tx = Prisma.TransactionClient;

/**
 * Who the database is told is asking. Row-level security policies read this, so a bug in a query cannot
 * return another user's rows: the database refuses.
 * - `user`: only that user's own rows are visible or writable.
 * - `system`: trusted server-side flows (sign-in, token refresh, admin actions). Never derived from a request.
 * - `anonymous`: no rows at all (only tables with open policies, such as audit inserts).
 */
export type DbScope =
  | { readonly kind: 'user'; readonly userId: string }
  | { readonly kind: 'system' }
  | { readonly kind: 'anonymous' };

export const asUser = (userId: string): DbScope => ({ kind: 'user', userId });
export const asSystem: DbScope = { kind: 'system' };
export const asAnonymous: DbScope = { kind: 'anonymous' };

export interface UnitOfWork {
  /** Runs `work` in one transaction with the scope applied. Rolls back if `work` throws. */
  run<T>(scope: DbScope, work: (tx: Tx) => Promise<T>): Promise<T>;
}
