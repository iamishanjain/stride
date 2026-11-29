import { PrismaPg } from '@prisma/adapter-pg';
import type { Config } from '../../config/env';
import type { Logger } from '../logging/logger';
import { PrismaClient } from './generated/client';
import type { Database } from './database';

export interface PrismaDatabase extends Database {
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
    async ping() {
      await client.$queryRaw`SELECT 1`;
    },
    async close() {
      await client.$disconnect();
    },
  };
}
