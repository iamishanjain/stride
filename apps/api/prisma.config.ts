import { defineConfig } from 'prisma/config';

/**
 * Prisma CLI configuration. `DATABASE_URL` is the application URL; `DATABASE_MIGRATION_URL`
 * (a separate role that may run DDL) is preferred for `migrate` commands when it is set.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    url: process.env['DATABASE_MIGRATION_URL'] ?? process.env['DATABASE_URL'] ?? '',
  },
});
