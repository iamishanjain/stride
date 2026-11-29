import { PrismaPg } from '@prisma/adapter-pg';
import type { Config } from '../../config/env';
import type { Logger } from '../logging/logger';
import { PrismaClient } from './generated/client';
import type { Database } from './database';
import type { DbScope, Tx, UnitOfWork } from './unit-of-work';

export interface PrismaDatabase extends Database, UnitOfWork {
  readonly client: PrismaClient;
}

/**
 * Creates the Prisma client over a pooled `pg` connection (Prisma 7 driver adapter).
 * Raw SQL, when needed, goes only through `client.$queryRaw` / `$executeRaw` tagged templates (bound parameters).
 */
export function createPrismaDatabase(
  config: Pick<Config, 'DATABASE_URL' | 'DATABASE_POOL_MAX'>,
  logger: Logger,
): PrismaDatabase {
  const adapter = new PrismaPg({
    connectionString: config.DATABASE_URL,
    max: config.DATABASE_POOL_MAX,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5000,
    // Statements that run too long are cancelled by the database itself.
    statement_timeout: 15_000,
    idle_in_transaction_session_timeout: 15_000,
  });
  const client = new PrismaClient({
    adapter,
    log: [
      { emit: 'event', level: 'warn' },
      { emit: 'event', level: 'error' },
    ],
  });
  client.$on('warn', (event) => {
    logger.warn({ target: event.target }, 'prisma warning');
  });
  client.$on('error', (event) => {
    logger.error({ target: event.target }, 'prisma error');
  });

  return {
    client,
    async run<T>(scope: DbScope, work: (tx: Tx) => Promise<T>): Promise<T> {
      return client.$transaction(
        async (tx) => {
          // `true` = local to this transaction, so a pooled connection never leaks one request's identity into the next.
          await tx.$executeRaw`SELECT set_config('app.scope', ${scope.kind}, true), set_config('app.user_id', ${scope.kind === 'user' ? scope.userId : ''}, true)`;
          return work(tx);
        },
        { timeout: 10_000, maxWait: 5000 },
      );
    },
    async ping() {
      await client.$queryRaw`SELECT 1`;
    },
    async close() {
      await client.$disconnect();
    },
  };
}
