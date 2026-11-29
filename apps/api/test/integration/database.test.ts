import { describe, expect, it } from 'vitest';
import { createLogger } from '../../src/platform/logging/logger';
import { createPrismaDatabase } from '../../src/platform/db/prisma';

/**
 * Runs against a real PostgreSQL after `prisma migrate deploy`. Skipped unless TEST_DATABASE_URL is set,
 * so `npm test` works anywhere; CI sets it using a Postgres service container.
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('database (real PostgreSQL)', () => {
  it('connects through the Prisma driver adapter and answers a ping', async () => {
    const database = createPrismaDatabase(
      { DATABASE_URL: url ?? '', DATABASE_POOL_MAX: 2 },
      createLogger({ level: 'silent' }),
    );
    try {
      await expect(database.ping()).resolves.toBeUndefined();
    } finally {
      await database.close();
    }
  });

  it('has the extensions the design relies on', async () => {
    const database = createPrismaDatabase(
      { DATABASE_URL: url ?? '', DATABASE_POOL_MAX: 2 },
      createLogger({ level: 'silent' }),
    );
    try {
      const rows = await database.client.$queryRaw<
        { extname: string }[]
      >`SELECT extname FROM pg_extension`;
      const names = rows.map((row) => row.extname);
      expect(names).toEqual(expect.arrayContaining(['citext', 'pg_trgm', 'pgcrypto']));
    } finally {
      await database.close();
    }
  });
});
