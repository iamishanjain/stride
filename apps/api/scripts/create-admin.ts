/* eslint-disable no-console -- an operator CLI: printing is its interface */
import { randomInt } from 'node:crypto';
import { parseArgs } from 'node:util';
import { loadConfig } from '../src/config/env';
import { AdminAccountsService, type StaffRole } from '../src/modules/admin/admin-accounts.service';
import { AuditRepository } from '../src/modules/audit/audit.repository';
import { AuditService } from '../src/modules/audit/audit.service';
import { UsersRepository } from '../src/modules/users/users.repository';
import { createPrismaDatabase } from '../src/platform/db/prisma';
import { createLogger } from '../src/platform/logging/logger';
import { PasswordHasher } from '../src/platform/security/password-hasher';
import { systemClock } from '../src/platform/time/clock';

/**
 * Operator tool: creates an admin, moderator or superadmin account.
 *
 *   npm run admin:create -- --email you@company.com --name "Your Name" [--role admin|superadmin|moderator]
 *
 * A strong one-time password is generated and printed once; sign in at the admin console, and you will be made to set up an
 * authenticator before getting a session. Change the password afterwards with "forgot password". Run it only from a machine
 * that is allowed to reach the production database.
 */
const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const generatePassword = (): string =>
  Array.from({ length: 24 }, () => ALPHABET.charAt(randomInt(ALPHABET.length))).join('');

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      name: { type: 'string' },
      role: { type: 'string', default: 'admin' },
    },
  });
  const role = values.role as StaffRole;
  if (!values.email || !values.name || !['admin', 'superadmin', 'moderator'].includes(role)) {
    console.error(
      'Usage: npm run admin:create -- --email <email> --name "<display name>" [--role admin|superadmin|moderator]',
    );
    process.exitCode = 2;
    return;
  }
  const config = loadConfig(process.env);
  const logger = createLogger({ level: 'warn' });
  const database = createPrismaDatabase(config, logger);
  try {
    const service = new AdminAccountsService(
      database,
      new UsersRepository(),
      new PasswordHasher({
        pepper: config.PASSWORD_PEPPER,
        memoryKib: config.ARGON2_MEMORY_KIB,
        timeCost: config.ARGON2_TIME_COST,
        parallelism: config.ARGON2_PARALLELISM,
        maxConcurrent: config.ARGON2_MAX_CONCURRENT,
      }),
      new AuditService(new AuditRepository(), config.IP_HASH_SALT),
      systemClock,
    );
    const password = generatePassword();
    const { userId } = await service.create({
      email: values.email,
      displayName: values.name,
      role,
      password,
    });
    console.log(`Created ${role} account ${userId} for ${values.email}`);
    console.log(`One-time password (shown once): ${password}`);
    console.log('Next: sign in to the admin console and set up your authenticator app.');
  } finally {
    await database.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'failed');
  process.exitCode = 1;
});
