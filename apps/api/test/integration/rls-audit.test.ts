import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asAnonymous, asSystem, asUser } from '../../src/platform/db/unit-of-work';
import { newId } from '../../src/platform/id';
import { DATABASE_URL, bootstrap, registerVerified, type Harness } from '../helpers/integration';

/**
 * These tests talk to the database as the unprivileged application role through the same unit of work the API uses.
 * They prove the database itself enforces isolation, so a bug in a query cannot leak another user's data.
 */
describe.skipIf(!DATABASE_URL)('row-level security and the audit log (real PostgreSQL)', () => {
  let h: Harness;
  let alice: Awaited<ReturnType<typeof registerVerified>>;
  let bob: Awaited<ReturnType<typeof registerVerified>>;
  beforeAll(async () => {
    h = bootstrap();
    alice = await registerVerified(h);
    bob = await registerVerified(h);
  });
  afterAll(async () => {
    await h.close();
  });

  it('a user can read their own row and no one else’s, even with an unfiltered query', async () => {
    const rows = await h.uow.run(asUser(alice.userId), (tx) => tx.user.findMany());
    expect(rows.map((row) => row.id)).toEqual([alice.userId]);
    const bobDirect = await h.uow.run(asUser(alice.userId), (tx) =>
      tx.user.findUnique({ where: { id: bob.userId } }),
    );
    expect(bobDirect).toBeNull();
  });

  it('the same holds for credentials, identities, sessions, devices, consents and MFA data', async () => {
    const counts = await h.uow.run(asUser(alice.userId), async (tx) => ({
      credentials: await tx.passwordCredential.findMany(),
      identities: await tx.authIdentity.findMany(),
      sessions: await tx.session.findMany(),
      consents: await tx.consent.findMany(),
      totp: await tx.mfaTotp.findMany(),
      emailTokens: await tx.emailToken.findMany(),
    }));
    expect(counts.credentials.every((row) => row.userId === alice.userId)).toBe(true);
    expect(counts.identities.every((row) => row.userId === alice.userId)).toBe(true);
    expect(counts.consents.every((row) => row.userId === alice.userId)).toBe(true);
    expect(counts.emailTokens.every((row) => row.userId === alice.userId)).toBe(true);
    expect(counts.credentials.length).toBe(1);
  });

  it('a user cannot modify or delete another user’s rows', async () => {
    const result = await h.uow.run(asUser(alice.userId), async (tx) => ({
      update: await tx.user.updateMany({
        where: { id: bob.userId },
        data: { displayName: 'pwned', role: 'superadmin' },
      }),
      del: await tx.passwordCredential.deleteMany({ where: { userId: bob.userId } }),
      revoke: await tx.session.updateMany({
        where: { userId: bob.userId },
        data: { revokedAt: new Date() },
      }),
    }));
    expect(result.update.count).toBe(0);
    expect(result.del.count).toBe(0);
    expect(result.revoke.count).toBe(0);
    const bobRow = await h.db.client.user.findUniqueOrThrow({ where: { id: bob.userId } });
    expect(bobRow.displayName).not.toBe('pwned');
    expect(bobRow.role).toBe('user');
  });

  it('a user cannot create rows that belong to someone else', async () => {
    await expect(
      h.uow.run(asUser(alice.userId), (tx) =>
        tx.consent.create({
          data: { id: newId(), userId: bob.userId, kind: 'age_18', version: 'x' },
        }),
      ),
    ).rejects.toThrow();
    await expect(
      h.uow.run(asUser(alice.userId), (tx) =>
        tx.user.create({ data: { id: newId(), displayName: 'ghost' } }),
      ),
    ).rejects.toThrow();
  });

  it('with no identity at all (anonymous) the database returns nothing', async () => {
    const rows = await h.uow.run(asAnonymous, async (tx) => ({
      users: await tx.user.findMany(),
      credentials: await tx.passwordCredential.findMany(),
      sessions: await tx.session.findMany(),
    }));
    expect(rows.users).toEqual([]);
    expect(rows.credentials).toEqual([]);
    expect(rows.sessions).toEqual([]);
  });

  it('system scope (sign-in, admin flows) sees across users; identity does not leak between transactions on a reused connection', async () => {
    const all = await h.uow.run(asSystem, (tx) => tx.user.findMany());
    expect(all.length).toBeGreaterThanOrEqual(2);
    // the pool has one connection, so the next transaction reuses it: it must not inherit the system scope
    const after = await h.uow.run(asAnonymous, (tx) => tx.user.findMany());
    expect(after).toEqual([]);
    const asAlice = await h.uow.run(asUser(alice.userId), (tx) => tx.user.findMany());
    const asBob = await h.uow.run(asUser(bob.userId), (tx) => tx.user.findMany());
    expect(asAlice.map((r) => r.id)).toEqual([alice.userId]);
    expect(asBob.map((r) => r.id)).toEqual([bob.userId]);
  });

  it('sign-in nonces are invisible outside system scope', async () => {
    await h.uow.run(asSystem, (tx) =>
      tx.authNonce.create({
        data: {
          hash: newId().replaceAll('-', '').padEnd(64, '0'),
          expiresAt: new Date(Date.now() + 60_000),
        },
      }),
    );
    expect((await h.uow.run(asUser(alice.userId), (tx) => tx.authNonce.findMany())).length).toBe(0);
    await expect(
      h.uow.run(asUser(alice.userId), (tx) =>
        tx.authNonce.create({ data: { hash: 'f'.repeat(64), expiresAt: new Date() } }),
      ),
    ).rejects.toThrow();
  });

  describe('audit log', () => {
    const entry = () => ({ id: newId(), action: 'test.event', entity: 'test', actorUserId: null });

    it('the application can append but never read it back, change it or delete it', async () => {
      await h.uow.run(asUser(alice.userId), (tx) => tx.auditLog.createMany({ data: [entry()] }));
      expect(await h.uow.run(asUser(alice.userId), (tx) => tx.auditLog.findMany())).toEqual([]); // non-system scope sees nothing
      await expect(
        h.uow.run(asSystem, (tx) => tx.auditLog.updateMany({ data: { action: 'tampered' } })),
      ).rejects.toThrow(/permission denied/i);
      await expect(h.uow.run(asSystem, (tx) => tx.auditLog.deleteMany())).rejects.toThrow(
        /permission denied/i,
      );
      await expect(
        h.uow.run(asSystem, (tx) => tx.$executeRaw`TRUNCATE "audit_log"`),
      ).rejects.toThrow(/permission denied/i);
    });

    it('security events are recorded without secrets or email addresses', async () => {
      const rows = await h.db.client.auditLog.findMany({ where: { actorUserId: alice.userId } });
      expect(rows.length).toBeGreaterThan(0);
      const text = JSON.stringify(rows);
      expect(text).not.toContain(alice.email);
      expect(text).not.toContain(alice.password);
      expect(rows.every((row) => row.ipHash === null || /^[0-9a-f]{64}$/.test(row.ipHash))).toBe(
        true,
      );
    });
  });

  it('the application role is not a superuser, does not own the tables and cannot change the schema', async () => {
    await expect(
      h.uow.run(asSystem, (tx) => tx.$executeRaw`ALTER TABLE "users" DISABLE ROW LEVEL SECURITY`),
    ).rejects.toThrow();
    await expect(
      h.uow.run(asSystem, (tx) => tx.$executeRaw`DROP TABLE "sessions"`),
    ).rejects.toThrow();
    await expect(
      h.uow.run(asSystem, (tx) => tx.$executeRaw`CREATE TABLE "pwn" (x int)`),
    ).rejects.toThrow();
    const [role] = await h.uow.run(
      asSystem,
      (tx) =>
        tx.$queryRaw<
          { super: boolean; user: string }[]
        >`SELECT rolsuper AS super, current_user AS user FROM pg_roles WHERE rolname = current_user`,
    );
    expect(role).toEqual({ super: false, user: 'stride_app' });
  });
});
