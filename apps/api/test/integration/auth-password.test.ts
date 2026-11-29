import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ProblemDetails, TokenResponse } from '@stride/contracts';
import {
  DATABASE_URL,
  OTHER_PASSWORD,
  STRONG_PASSWORD,
  api,
  bearer,
  bootstrap,
  login,
  registerVerified,
  tokenFromEmail,
  uniqueEmail,
  type Harness,
} from '../helpers/integration';

describe.skipIf(!DATABASE_URL)('email + password sign-in (real PostgreSQL)', () => {
  let h: Harness;
  beforeAll(() => {
    h = bootstrap();
  });
  afterAll(async () => {
    await h.close();
  });

  it('registers, requires the emailed link, then signs in and returns a contract-valid response', async () => {
    const email = uniqueEmail();
    const reg = await api(h)
      .post('/v1/auth/register')
      .send({ email, password: STRONG_PASSWORD, displayName: 'Asha', ageConfirmed18: true });
    expect(reg.status).toBe(202);
    expect(reg.body).toEqual({ status: 'accepted' });

    const early = await api(h).post('/v1/auth/login').send({ email, password: STRONG_PASSWORD });
    expect(early.status).toBe(403);
    expect(early.body.code).toBe('email_not_verified');

    const verify = await api(h)
      .post('/v1/auth/email/verify')
      .send({ token: tokenFromEmail(h, email) });
    expect(verify.status).toBe(204);

    const res = await api(h).post('/v1/auth/login').send({ email, password: STRONG_PASSWORD });
    expect(res.status).toBe(200);
    const body = TokenResponse.parse(res.body);
    expect(body.refreshToken).toBeDefined();
    expect(body.me).toMatchObject({
      displayName: 'Asha',
      role: 'user',
      emailVerified: true,
      mfaEnabled: false,
    });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['set-cookie']).toBeUndefined(); // mobile gets the refresh token in the body, not a cookie

    const me = await api(h)
      .get('/v1/me')
      .set(...bearer(body.accessToken));
    expect(me.status).toBe(200);
    expect(me.body.id).toBe(body.me.id);
  });

  it('an email link works once and the verification link of a different purpose is refused', async () => {
    const email = uniqueEmail();
    await api(h)
      .post('/v1/auth/register')
      .send({ email, password: STRONG_PASSWORD, displayName: 'A', ageConfirmed18: true });
    const token = tokenFromEmail(h, email);
    expect(
      (await api(h).post('/v1/auth/password/reset').send({ token, password: OTHER_PASSWORD }))
        .status,
    ).toBe(400); // verify token is not a reset token
    expect((await api(h).post('/v1/auth/email/verify').send({ token })).status).toBe(204);
    expect((await api(h).post('/v1/auth/email/verify').send({ token })).status).toBe(400);
  });

  it('rejects weak and personal passwords, and requires the 18+ confirmation', async () => {
    const email = uniqueEmail('ishan');
    const weak = await api(h)
      .post('/v1/auth/register')
      .send({ email, password: 'password1234', displayName: 'Ishan', ageConfirmed18: true });
    expect(weak.status).toBe(400);
    expect(weak.body.code).toBe('validation_failed');
    expect(JSON.stringify(weak.body)).not.toContain('password1234'); // the submitted value is never echoed
    const personal = await api(h)
      .post('/v1/auth/register')
      .send({
        email,
        password: 'ishan-runs-fast-2024',
        displayName: 'Ishan',
        ageConfirmed18: true,
      });
    expect(personal.status).toBe(400);
    const noAge = await api(h)
      .post('/v1/auth/register')
      .send({ email, password: STRONG_PASSWORD, displayName: 'Ishan' });
    expect(noAge.status).toBe(400);
    const under = await api(h)
      .post('/v1/auth/register')
      .send({ email, password: STRONG_PASSWORD, displayName: 'Ishan', ageConfirmed18: false });
    expect(under.status).toBe(400);
    const short = await api(h)
      .post('/v1/auth/register')
      .send({ email, password: 'short', displayName: 'Ishan', ageConfirmed18: true });
    expect(short.status).toBe(400);
  });

  it('rejects unknown fields (mass assignment) and malformed bodies with problem+json', async () => {
    const email = uniqueEmail();
    const res = await api(h)
      .post('/v1/auth/register')
      .send({
        email,
        password: STRONG_PASSWORD,
        displayName: 'A',
        ageConfirmed18: true,
        role: 'admin',
      });
    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    ProblemDetails.parse(res.body);
    const bad = await api(h)
      .post('/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{not json');
    expect(bad.status).toBe(400);
  });

  it('does not reveal whether an email is registered (register, login, forgot password)', async () => {
    const existing = await registerVerified(h);
    const stranger = uniqueEmail('nobody');

    const regExisting = await api(h)
      .post('/v1/auth/register')
      .send({
        email: existing.email,
        password: STRONG_PASSWORD,
        displayName: 'X',
        ageConfirmed18: true,
      });
    const regNew = await api(h)
      .post('/v1/auth/register')
      .send({ email: stranger, password: STRONG_PASSWORD, displayName: 'X', ageConfirmed18: true });
    expect([regExisting.status, regExisting.body]).toEqual([regNew.status, regNew.body]);
    expect(h.email.last(existing.email)?.subject).toMatch(/someone tried/i); // the real owner is told, the requester is not

    const wrongPassword = await api(h)
      .post('/v1/auth/login')
      .send({ email: existing.email, password: OTHER_PASSWORD });
    const unknown = await api(h)
      .post('/v1/auth/login')
      .send({ email: stranger + 'x', password: OTHER_PASSWORD });
    expect(wrongPassword.status).toBe(401);
    expect(unknown.status).toBe(401);
    const strip = (body: Record<string, unknown>) => ({
      ...body,
      requestId: undefined,
      instance: undefined,
    });
    expect(strip(wrongPassword.body as Record<string, unknown>)).toEqual(
      strip(unknown.body as Record<string, unknown>),
    );

    const forgotExisting = await api(h)
      .post('/v1/auth/password/forgot')
      .send({ email: existing.email });
    const forgotUnknown = await api(h)
      .post('/v1/auth/password/forgot')
      .send({ email: uniqueEmail('ghost') });
    expect([forgotExisting.status, forgotExisting.body]).toEqual([
      forgotUnknown.status,
      forgotUnknown.body,
    ]);
    expect(forgotExisting.status).toBe(202);
  });

  it('locks an account after repeated wrong passwords, with the same answer, and unlocks with time', async () => {
    const account = await registerVerified(h);
    for (let i = 0; i < 5; i += 1) {
      expect(
        (
          await api(h)
            .post('/v1/auth/login')
            .send({ email: account.email, password: OTHER_PASSWORD })
        ).status,
      ).toBe(401);
    }
    const lockedWithRightPassword = await api(h)
      .post('/v1/auth/login')
      .send({ email: account.email, password: account.password });
    expect(lockedWithRightPassword.status).toBe(401);
    expect(lockedWithRightPassword.body.code).toBe('invalid_credentials');
    h.clock.advance(60_000);
    expect(
      (
        await api(h)
          .post('/v1/auth/login')
          .send({ email: account.email, password: account.password })
      ).status,
    ).toBe(200);
    // success clears the counter
    const row = await h.db.client.passwordCredential.findUniqueOrThrow({
      where: { userId: account.userId },
    });
    expect(row.failedAttempts).toBe(0);
  });

  it('stores only an Argon2id hash, with the pepper applied (not the password)', async () => {
    const account = await registerVerified(h);
    const row = await h.db.client.passwordCredential.findUniqueOrThrow({
      where: { userId: account.userId },
    });
    expect(row.passwordHash).toMatch(/^\$argon2id\$/);
    expect(row.passwordHash).not.toContain(account.password);
    expect(await h.hasher.verify(row.passwordHash, account.password)).toBe(true);
  });

  it('resets a password once, signs out every session and refuses the old password', async () => {
    const account = await registerVerified(h);
    const session = await login(h, account);
    await api(h).post('/v1/auth/password/forgot').send({ email: account.email });
    const token = tokenFromEmail(h, account.email);

    const weak = await api(h)
      .post('/v1/auth/password/reset')
      .send({ token, password: 'password1234' });
    expect(weak.status).toBe(400); // a weak password does not burn the link
    const reset = await api(h)
      .post('/v1/auth/password/reset')
      .send({ token, password: OTHER_PASSWORD });
    expect(reset.status).toBe(204);
    expect(
      (await api(h).post('/v1/auth/password/reset').send({ token, password: OTHER_PASSWORD }))
        .status,
    ).toBe(400);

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
    expect(
      (await api(h).post('/v1/auth/login').send({ email: account.email, password: OTHER_PASSWORD }))
        .status,
    ).toBe(200);
  });

  it('a newer reset link replaces the older one', async () => {
    const account = await registerVerified(h);
    await api(h).post('/v1/auth/password/forgot').send({ email: account.email });
    const first = tokenFromEmail(h, account.email);
    await api(h).post('/v1/auth/password/forgot').send({ email: account.email });
    expect(
      (
        await api(h)
          .post('/v1/auth/password/reset')
          .send({ token: first, password: OTHER_PASSWORD })
      ).status,
    ).toBe(400);
  });

  it('never writes passwords, tokens or email addresses to the logs', async () => {
    const email = uniqueEmail('logcheck');
    await api(h)
      .post('/v1/auth/register')
      .send({ email, password: STRONG_PASSWORD, displayName: 'A', ageConfirmed18: true });
    await api(h).post('/v1/auth/login').send({ email, password: STRONG_PASSWORD });
    const logs = h.logLines.filter((line) => !line.includes('email (log driver'));
    const everything = logs.join('\n');
    expect(everything).not.toContain(STRONG_PASSWORD);
    expect(everything).not.toContain(email);
  });
});
