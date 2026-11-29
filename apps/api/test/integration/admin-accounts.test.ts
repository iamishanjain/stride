import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AdminAccountsService } from '../../src/modules/admin/admin-accounts.service';
import { AuditRepository } from '../../src/modules/audit/audit.repository';
import { AuditService } from '../../src/modules/audit/audit.service';
import { UsersRepository } from '../../src/modules/users/users.repository';
import { systemClock } from '../../src/platform/time/clock';
import {
  DATABASE_URL,
  STRONG_PASSWORD,
  api,
  bearer,
  adminSession,
  bootstrap,
  uniqueEmail,
  type Harness,
} from '../helpers/integration';

describe.skipIf(!DATABASE_URL)('operator-created admin accounts (real PostgreSQL)', () => {
  let h: Harness;
  let service: AdminAccountsService;
  beforeAll(() => {
    h = bootstrap();
    service = new AdminAccountsService(
      h.uow,
      new UsersRepository(),
      h.hasher,
      new AuditService(new AuditRepository(), h.config.IP_HASH_SALT),
      systemClock,
    );
  });
  afterAll(async () => {
    await h.close();
  });

  it('creates a staff account that must use an authenticator and can reach the admin API only after enrolling', async () => {
    const email = uniqueEmail('staff');
    const { userId } = await service.create({
      email,
      displayName: 'Staff Person',
      role: 'admin',
      password: STRONG_PASSWORD,
    });
    const user = await h.db.client.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user).toMatchObject({ role: 'admin', mfaRequired: true, status: 'active' });
    const session = await adminSession(h, { email, password: STRONG_PASSWORD, userId });
    expect(
      (
        await api(h)
          .get('/v1/admin/flags')
          .set(...bearer(session.accessToken))
      ).status,
    ).toBe(200);
    const audit = await h.db.client.auditLog.findFirst({
      where: { action: 'admin.account_created', entityId: userId },
    });
    expect(audit?.metadata).toEqual({ role: 'admin', via: 'cli' });
  });

  it('refuses a duplicate email and a weak password', async () => {
    const email = uniqueEmail('staff');
    await service.create({
      email,
      displayName: 'One',
      role: 'moderator',
      password: STRONG_PASSWORD,
    });
    await expect(
      service.create({
        email: email.toUpperCase(),
        displayName: 'Two',
        role: 'admin',
        password: STRONG_PASSWORD,
      }),
    ).rejects.toThrow(/already exists/);
    await expect(
      service.create({
        email: uniqueEmail('staff'),
        displayName: 'Weak',
        role: 'admin',
        password: 'password1234',
      }),
    ).rejects.toThrow();
  });

  it('there is no HTTP route that creates staff or changes roles', async () => {
    for (const path of ['/v1/admin/users', '/v1/admin/accounts', '/v1/auth/register-admin']) {
      expect((await api(h).post(path).send({ email: 'x@example.com', role: 'admin' })).status).toBe(
        404,
      );
    }
    const res = await api(h)
      .post('/v1/auth/register')
      .send({
        email: uniqueEmail(),
        password: STRONG_PASSWORD,
        displayName: 'Sneaky',
        ageConfirmed18: true,
        role: 'superadmin',
      });
    expect(res.status).toBe(400); // an unknown field is rejected, not ignored
  });
});
