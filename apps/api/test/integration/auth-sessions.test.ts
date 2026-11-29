import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SignJWT } from 'jose';
import {
  DATABASE_URL,
  api,
  bearer,
  bootstrap,
  login,
  registerVerified,
  type Harness,
} from '../helpers/integration';

const DAY = 86_400_000;

describe.skipIf(!DATABASE_URL)('sessions and tokens (real PostgreSQL)', () => {
  let h: Harness;
  beforeAll(() => {
    h = bootstrap();
  });
  afterAll(async () => {
    await h.close();
  });

  it('rotates the refresh token on every use', async () => {
    const account = await registerVerified(h);
    const first = await login(h, account);
    const res = await api(h).post('/v1/auth/refresh').send({ refreshToken: first.refreshToken });
    expect(res.status).toBe(200);
    expect(res.body.refreshToken).toBeDefined();
    expect(res.body.refreshToken).not.toBe(first.refreshToken);
    expect(
      (
        await api(h)
          .get('/v1/me')
          .set(...bearer(res.body.accessToken as string))
      ).status,
    ).toBe(200);
    // the access token from before the refresh still works until it expires: its session family is still alive
    expect(
      (
        await api(h)
          .get('/v1/me')
          .set(...bearer(first.accessToken))
      ).status,
    ).toBe(200);
  });

  it('reusing a spent refresh token revokes the whole family, including the newest token', async () => {
    const account = await registerVerified(h);
    const first = await login(h, account);
    const second = await api(h).post('/v1/auth/refresh').send({ refreshToken: first.refreshToken });
    const newest = second.body.refreshToken as string;

    const replay = await api(h).post('/v1/auth/refresh').send({ refreshToken: first.refreshToken }); // the thief
    expect(replay.status).toBe(401);
    expect((await api(h).post('/v1/auth/refresh').send({ refreshToken: newest })).status).toBe(401); // the victim is signed out too
    expect(
      (
        await api(h)
          .get('/v1/me')
          .set(...bearer(second.body.accessToken as string))
      ).status,
    ).toBe(401); // and so is the access token
    const audit = await h.db.client.auditLog.findMany({
      where: { action: 'session.reuse_detected', actorUserId: account.userId },
    });
    expect(audit.length).toBeGreaterThan(0);
  });

  it('two simultaneous refreshes with one token: only one wins', async () => {
    const account = await registerVerified(h);
    const session = await login(h, account);
    const results = await Promise.all([
      api(h).post('/v1/auth/refresh').send({ refreshToken: session.refreshToken }),
      api(h).post('/v1/auth/refresh').send({ refreshToken: session.refreshToken }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it('a refresh token that is unknown, malformed or missing is rejected', async () => {
    expect(
      (
        await api(h)
          .post('/v1/auth/refresh')
          .send({ refreshToken: 'x'.repeat(43) })
      ).status,
    ).toBe(401);
    expect((await api(h).post('/v1/auth/refresh').send({})).status).toBe(401);
    expect((await api(h).post('/v1/auth/refresh').send({ refreshToken: 'short' })).status).toBe(
      400,
    );
  });

  it('logout revokes the session; logging out twice is fine', async () => {
    const account = await registerVerified(h);
    const session = await login(h, account);
    expect(
      (await api(h).post('/v1/auth/logout').send({ refreshToken: session.refreshToken })).status,
    ).toBe(204);
    expect(
      (await api(h).post('/v1/auth/logout').send({ refreshToken: session.refreshToken })).status,
    ).toBe(204);
    expect(
      (
        await api(h)
          .get('/v1/me')
          .set(...bearer(session.accessToken))
      ).status,
    ).toBe(401);
    expect(
      (await api(h).post('/v1/auth/refresh').send({ refreshToken: session.refreshToken })).status,
    ).toBe(401);
  });

  it('logout-all signs the user out of every device', async () => {
    const account = await registerVerified(h);
    const a = await login(h, account);
    const b = await login(h, account);
    expect(
      (
        await api(h)
          .post('/v1/auth/logout-all')
          .set(...bearer(a.accessToken))
      ).status,
    ).toBe(204);
    expect(
      (
        await api(h)
          .get('/v1/me')
          .set(...bearer(b.accessToken))
      ).status,
    ).toBe(401);
    expect(
      (await api(h).post('/v1/auth/refresh').send({ refreshToken: b.refreshToken })).status,
    ).toBe(401);
  });

  it('idle refresh tokens expire, and a session cannot be refreshed past its absolute lifetime', async () => {
    const account = await registerVerified(h);
    const session = await login(h, account);
    h.clock.advance(31 * DAY); // refresh token lifetime is 30 days
    expect(
      (await api(h).post('/v1/auth/refresh').send({ refreshToken: session.refreshToken })).status,
    ).toBe(401);

    const kept = await login(h, account);
    let token = kept.refreshToken;
    // refreshing every 20 days keeps each token fresh, but the 90-day family end still stops the chain
    let lastStatus = 200;
    for (let i = 0; i < 6 && lastStatus === 200; i += 1) {
      h.clock.advance(20 * DAY);
      const res = await api(h).post('/v1/auth/refresh').send({ refreshToken: token });
      lastStatus = res.status;
      if (res.status === 200) token = res.body.refreshToken as string;
    }
    expect(lastStatus).toBe(401);
  });

  it('web sessions: cookie only, HttpOnly, SameSite=Strict, and CSRF-protected', async () => {
    const account = await registerVerified(h);
    const res = await api(h)
      .post('/v1/auth/login')
      .send({ email: account.email, password: account.password, client: 'dashboard' });
    expect(res.status).toBe(200);
    expect(res.body.refreshToken).toBeUndefined(); // never in a body a script could read
    const cookies = res.headers['set-cookie'] as unknown as string[];
    const cookie = cookies.find((c) => c.startsWith('stride_rt='));
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    const pair = cookie!.split(';')[0]!;

    expect((await api(h).post('/v1/auth/refresh').set('Cookie', pair).send({})).status).toBe(403);
    const evil = await api(h)
      .post('/v1/auth/refresh')
      .set('Cookie', pair)
      .set('Origin', 'https://evil.example')
      .set('X-Stride-CSRF', '1')
      .send({});
    expect(evil.status).toBe(403);
    // the blocked attempts did not spend the token
    const ok = await api(h)
      .post('/v1/auth/refresh')
      .set('Cookie', pair)
      .set('Origin', 'https://app.example.com')
      .set('X-Stride-CSRF', '1')
      .send({});
    expect(ok.status).toBe(200);
    expect(ok.body.refreshToken).toBeUndefined();
    expect(
      (ok.headers['set-cookie'] as unknown as string[]).some((c) => c.startsWith('stride_rt=')),
    ).toBe(true);
  });

  it('a mobile token is refused in the web cookie and a web token is refused in the body', async () => {
    const account = await registerVerified(h);
    const mobile = await login(h, account);
    const asCookie = await api(h)
      .post('/v1/auth/refresh')
      .set('Cookie', `stride_rt=${mobile.refreshToken}`)
      .set('X-Stride-CSRF', '1')
      .send({});
    expect(asCookie.status).toBe(401);

    const web = await api(h)
      .post('/v1/auth/login')
      .send({ email: account.email, password: account.password, client: 'dashboard' });
    const webToken = (web.headers['set-cookie'] as unknown as string[])
      .find((c) => c.startsWith('stride_rt='))!
      .split(';')[0]!
      .split('=')[1]!;
    expect((await api(h).post('/v1/auth/refresh').send({ refreshToken: webToken })).status).toBe(
      401,
    );
  });

  describe('access token attacks', () => {
    it.each([
      ['no header', undefined],
      ['not a bearer scheme', 'Basic abc'],
      ['empty bearer', 'Bearer '],
      ['garbage', 'Bearer not.a.jwt'],
      [
        'unsigned (alg none)',
        `Bearer ${Buffer.from('{"alg":"none","typ":"at+jwt"}').toString('base64url')}.${Buffer.from('{"sub":"x"}').toString('base64url')}.`,
      ],
    ])('%s -> 401', async (_name, header) => {
      const req = api(h).get('/v1/me');
      if (header) req.set('Authorization', header);
      const res = await req;
      expect(res.status).toBe(401);
      expect(res.headers['www-authenticate']).toBe('Bearer');
      expect(JSON.stringify(res.body)).not.toMatch(/stack|jwt|signature/i);
    });

    it('a tampered payload is rejected', async () => {
      const account = await registerVerified(h);
      const { accessToken } = await login(h, account);
      const [header, payload, signature] = accessToken.split('.') as [string, string, string];
      const forged = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Record<
        string,
        unknown
      >;
      forged.sub = '00000000-0000-7000-8000-000000000001';
      const res = await api(h)
        .get('/v1/me')
        .set(
          ...bearer(
            `${header}.${Buffer.from(JSON.stringify(forged)).toString('base64url')}.${signature}`,
          ),
        );
      expect(res.status).toBe(401);
    });

    it('a token signed with a different algorithm and secret is rejected', async () => {
      const account = await registerVerified(h);
      const key = new TextEncoder().encode('attacker-secret-attacker-secret-attacker');
      const forged = await new SignJWT({ sid: account.userId, cl: 'mobile', amr: ['pwd'] })
        .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt', kid: h.config.JWT_KEY_ID })
        .setSubject(account.userId)
        .setIssuer(h.config.JWT_ISSUER)
        .setAudience(h.config.JWT_AUDIENCE)
        .setExpirationTime('10m')
        .sign(key);
      expect(
        (
          await api(h)
            .get('/v1/me')
            .set(...bearer(forged))
        ).status,
      ).toBe(401);
    });

    it('a refresh token is not an access token', async () => {
      const account = await registerVerified(h);
      const session = await login(h, account);
      expect(
        (
          await api(h)
            .get('/v1/me')
            .set(...bearer(session.refreshToken))
        ).status,
      ).toBe(401);
    });

    it('a suspended account loses access immediately, not when the token expires', async () => {
      const account = await registerVerified(h);
      const session = await login(h, account);
      expect(
        (
          await api(h)
            .get('/v1/me')
            .set(...bearer(session.accessToken))
        ).status,
      ).toBe(200);
      await h.db.client.user.update({
        where: { id: account.userId },
        data: { status: 'suspended' },
      });
      expect(
        (
          await api(h)
            .get('/v1/me')
            .set(...bearer(session.accessToken))
        ).status,
      ).toBe(401);
      expect(
        (await api(h).post('/v1/auth/refresh').send({ refreshToken: session.refreshToken })).status,
      ).toBe(401);
      expect(
        (
          await api(h)
            .post('/v1/auth/login')
            .send({ email: account.email, password: account.password })
        ).status,
      ).toBe(401);
    });
  });
});
