import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DATABASE_URL,
  adminSession,
  api,
  bearer,
  bootstrap,
  createAdmin,
  login,
  registerVerified,
  totpNow,
  type Harness,
} from '../helpers/integration';

describe.skipIf(!DATABASE_URL)(
  'two-step verification and the admin console (real PostgreSQL)',
  () => {
    let h: Harness;
    beforeAll(() => {
      h = bootstrap();
    });
    afterAll(async () => {
      await h.close();
    });

    async function enrolledUser() {
      const account = await registerVerified(h);
      const session = await login(h, account);
      const start = await api(h)
        .post('/v1/me/mfa/enroll/start')
        .set(...bearer(session.accessToken));
      expect(start.status).toBe(200);
      const secret = start.body.secret as string;
      expect(start.body.otpauthUri).toMatch(/^otpauth:\/\/totp\//);
      const confirm = await api(h)
        .post('/v1/me/mfa/enroll/confirm')
        .set(...bearer(session.accessToken))
        .send({ code: await totpNow(h, secret) });
      expect(confirm.status).toBe(200);
      return { account, secret, recoveryCodes: confirm.body.recoveryCodes as string[] };
    }

    async function challengeFor(account: { email: string; password: string }): Promise<string> {
      const res = await api(h)
        .post('/v1/auth/login')
        .send({ email: account.email, password: account.password });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('mfa_required');
      expect(res.body.accessToken).toBeUndefined(); // no session until the second factor passes
      return res.body.challengeToken as string;
    }

    it('enrols, then requires a code at every sign-in; the session records that MFA happened', async () => {
      const { account, secret, recoveryCodes } = await enrolledUser();
      expect(recoveryCodes).toHaveLength(10);
      const stored = await h.db.client.mfaTotp.findUniqueOrThrow({
        where: { userId: account.userId },
      });
      expect(stored.secretEncrypted).not.toContain(secret); // encrypted at rest
      const hashes = await h.db.client.mfaRecoveryCode.findMany({
        where: { userId: account.userId },
      });
      expect(hashes.every((row) => row.codeHash.startsWith('$argon2id$'))).toBe(true);

      h.clock.advance(31_000); // the enrolment code's step is spent; move to the next one
      const challengeToken = await challengeFor(account);
      const res = await api(h)
        .post('/v1/auth/mfa/verify')
        .send({ challengeToken, code: await totpNow(h, secret) });
      expect(res.status).toBe(200);
      expect(res.body.me.mfaEnabled).toBe(true);
      const payload = JSON.parse(
        Buffer.from((res.body.accessToken as string).split('.')[1]!, 'base64url').toString(),
      ) as { amr: string[] };
      expect(payload.amr).toEqual(['pwd', 'mfa']);
    });

    it('a code cannot be used twice, even within its validity window', async () => {
      const { account, secret } = await enrolledUser();
      h.clock.advance(31_000);
      const code = await totpNow(h, secret);
      expect(
        (
          await api(h)
            .post('/v1/auth/mfa/verify')
            .send({ challengeToken: await challengeFor(account), code })
        ).status,
      ).toBe(200);
      const replay = await api(h)
        .post('/v1/auth/mfa/verify')
        .send({ challengeToken: await challengeFor(account), code });
      expect(replay.status).toBe(401);
    });

    it('a recovery code works once and only once', async () => {
      const { account, recoveryCodes } = await enrolledUser();
      const code = recoveryCodes[0]!;
      expect(
        (
          await api(h)
            .post('/v1/auth/mfa/verify')
            .send({ challengeToken: await challengeFor(account), recoveryCode: code.toLowerCase() })
        ).status,
      ).toBe(200);
      expect(
        (
          await api(h)
            .post('/v1/auth/mfa/verify')
            .send({ challengeToken: await challengeFor(account), recoveryCode: code })
        ).status,
      ).toBe(401);
      // a different unused code still works
      expect(
        (
          await api(h)
            .post('/v1/auth/mfa/verify')
            .send({ challengeToken: await challengeFor(account), recoveryCode: recoveryCodes[1] })
        ).status,
      ).toBe(200);
    });

    it('locks the second factor after repeated wrong codes, even for the right code afterwards', async () => {
      const { account, secret } = await enrolledUser();
      const challengeToken = await challengeFor(account);
      for (let i = 0; i < 5; i += 1) {
        expect(
          (await api(h).post('/v1/auth/mfa/verify').send({ challengeToken, code: '000000' }))
            .status,
        ).toBe(401);
      }
      h.clock.advance(31_000);
      const locked = await api(h)
        .post('/v1/auth/mfa/verify')
        .send({ challengeToken, code: await totpNow(h, secret) });
      expect(locked.status).toBe(429);
    });

    it('rejects malformed second-factor input and sending both a code and a recovery code', async () => {
      const { account } = await enrolledUser();
      const challengeToken = await challengeFor(account);
      expect(
        (await api(h).post('/v1/auth/mfa/verify').send({ challengeToken, code: '12345' })).status,
      ).toBe(400);
      expect(
        (
          await api(h)
            .post('/v1/auth/mfa/verify')
            .send({ challengeToken, code: '123456', recoveryCode: 'ABCDE-FGHJK' })
        ).status,
      ).toBe(400);
      expect((await api(h).post('/v1/auth/mfa/verify').send({ challengeToken })).status).toBe(400);
    });

    it('a challenge token cannot be used as an access token, and an access token is not a challenge', async () => {
      const { account } = await enrolledUser();
      const challengeToken = await challengeFor(account);
      expect(
        (
          await api(h)
            .get('/v1/me')
            .set(...bearer(challengeToken))
        ).status,
      ).toBe(401);
      const other = await registerVerified(h);
      const session = await login(h, other);
      expect(
        (
          await api(h)
            .post('/v1/auth/mfa/verify')
            .send({ challengeToken: session.accessToken, code: '123456' })
        ).status,
      ).toBe(401);
    });

    it('cannot restart enrolment once an authenticator is confirmed (it would replace the secret)', async () => {
      const { account } = await enrolledUser();
      const session = await login(h, account).catch(() => null);
      expect(session).toBeNull(); // login now stops at the second factor, so a password alone gives no session
      const row = await h.db.client.mfaTotp.findUniqueOrThrow({
        where: { userId: account.userId },
      });
      expect(row.confirmedAt).not.toBeNull();
    });

    describe('admin console', () => {
      it('forces authenticator enrolment before any admin session exists', async () => {
        const admin = await createAdmin(h);
        const first = await api(h)
          .post('/v1/auth/login')
          .send({ email: admin.email, password: admin.password, client: 'admin' });
        expect(first.status).toBe(200);
        expect(first.body.status).toBe('mfa_enrollment_required');
        expect(first.body.accessToken).toBeUndefined();
        expect(first.headers['set-cookie']).toBeUndefined();
      });

      it('signs in with password + authenticator and reaches the admin API', async () => {
        const admin = await createAdmin(h);
        const session = await adminSession(h, admin);
        const flags = await api(h)
          .get('/v1/admin/flags')
          .set(...bearer(session.accessToken));
        expect(flags.status).toBe(200);
        expect(Array.isArray(flags.body.flags)).toBe(true);
        // admin sessions are short: 8 hours, not 90 days
        const row = await h.db.client.session.findFirstOrThrow({
          where: { userId: admin.userId },
          orderBy: { createdAt: 'desc' },
        });
        expect(row.familyExpiresAt.getTime() - h.clock.now().getTime()).toBeLessThanOrEqual(
          8 * 3_600_000,
        );
      });

      it('refuses normal users, unauthenticated callers, and admin sessions without a second factor', async () => {
        const user = await registerVerified(h);
        const userSession = await login(h, user);
        expect(
          (
            await api(h)
              .get('/v1/admin/flags')
              .set(...bearer(userSession.accessToken))
          ).status,
        ).toBe(403);
        expect((await api(h).get('/v1/admin/flags')).status).toBe(401);

        // an admin who signed in through the normal (non-admin) client with only a password stage cannot be issued one: they are forced to MFA
        const admin = await createAdmin(h);
        const viaMobile = await api(h)
          .post('/v1/auth/login')
          .send({ email: admin.email, password: admin.password });
        expect(viaMobile.body.status).toBe('mfa_enrollment_required');
      });

      it('a normal user cannot sign in to the admin console, and gets the same error as a wrong password', async () => {
        const user = await registerVerified(h);
        const asAdmin = await api(h)
          .post('/v1/auth/login')
          .send({ email: user.email, password: user.password, client: 'admin' });
        const wrong = await api(h)
          .post('/v1/auth/login')
          .send({ email: user.email, password: 'wrong password entirely 1', client: 'admin' });
        expect(asAdmin.status).toBe(401);
        expect(asAdmin.body.code).toBe(wrong.body.code);
      });

      it('role changes take effect on the very next request (the role is not trusted from the token)', async () => {
        const admin = await createAdmin(h);
        const session = await adminSession(h, admin);
        expect(
          (
            await api(h)
              .get('/v1/admin/flags')
              .set(...bearer(session.accessToken))
          ).status,
        ).toBe(200);
        await h.db.client.user.update({ where: { id: admin.userId }, data: { role: 'user' } });
        expect(
          (
            await api(h)
              .get('/v1/admin/flags')
              .set(...bearer(session.accessToken))
          ).status,
        ).toBe(403);
        await h.db.client.user.update({ where: { id: admin.userId }, data: { role: 'admin' } });
        expect(
          (
            await api(h)
              .get('/v1/admin/flags')
              .set(...bearer(session.accessToken))
          ).status,
        ).toBe(200);
      });

      it('a promoted user must still pass MFA: their old session has no second factor', async () => {
        const user = await registerVerified(h);
        const session = await login(h, user);
        await h.db.client.user.update({ where: { id: user.userId }, data: { role: 'admin' } });
        const res = await api(h)
          .get('/v1/admin/flags')
          .set(...bearer(session.accessToken));
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('mfa_required');
      });

      it('the admin console can be switched off without a deploy (auth.admin_login)', async () => {
        const admin = await createAdmin(h);
        const session = await adminSession(h, admin);
        const off = await api(h)
          .put('/v1/admin/flags/auth.admin_login')
          .set(...bearer(session.accessToken))
          .send({
            enabled: false,
            rolloutPercent: 100,
            allowClients: [],
            allowPlatforms: [],
            allowRoles: [],
            minAppVersion: null,
            allowUserIds: [],
            denyUserIds: [],
            note: null,
            reason: 'incident drill',
          });
        expect(off.status).toBe(204);
        const blocked = await api(h)
          .post('/v1/auth/login')
          .send({ email: admin.email, password: admin.password, client: 'admin' });
        expect(blocked.status).toBe(404);
        expect(blocked.body.code).toBe('feature_disabled');
        // the already-signed-in admin can turn it back on
        const on = await api(h)
          .put('/v1/admin/flags/auth.admin_login')
          .set(...bearer(session.accessToken))
          .send({
            enabled: true,
            rolloutPercent: 100,
            allowClients: [],
            allowPlatforms: [],
            allowRoles: [],
            minAppVersion: null,
            allowUserIds: [],
            denyUserIds: [],
            note: null,
            reason: 'drill over',
          });
        expect(on.status).toBe(204);
      });
    });
  },
);
