import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

/**
 * Prepares the real PostgreSQL used by the integration tests (only when TEST_DATABASE_URL is set; it must be a
 * superuser URL for a disposable database). Starts from an empty schema, creates the unprivileged `stride_app` role the
 * way infra does, then applies the real migration files in order, so the tests run against exactly what production gets.
 */
export default async function setup(): Promise<void> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return;
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('DROP SCHEMA IF EXISTS public CASCADE');
    await client.query('CREATE SCHEMA public');
    await client.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stride_app') THEN CREATE ROLE stride_app NOLOGIN; END IF;
    END $$`);
    const dir = join(import.meta.dirname, '..', 'prisma', 'migrations');
    for (const name of readdirSync(dir)
      .filter((entry) => /^\d{4}_/.test(entry))
      .sort()) {
      await client.query(readFileSync(join(dir, name, 'migration.sql'), 'utf8'));
    }
    // `prisma dev` (the embedded Postgres used locally) records changes in its own schema; the unprivileged role must be
    // able to touch it or every write fails. Real PostgreSQL has no such schema, so this is a no-op there.
    await client.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = '_prisma_dev_wal') THEN
        GRANT USAGE, CREATE ON SCHEMA _prisma_dev_wal TO stride_app;
        GRANT ALL ON ALL TABLES IN SCHEMA _prisma_dev_wal TO stride_app;
        GRANT ALL ON ALL SEQUENCES IN SCHEMA _prisma_dev_wal TO stride_app;
        GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA _prisma_dev_wal TO stride_app;
      END IF;
    END $$`);
  } finally {
    await client.end();
  }
}
