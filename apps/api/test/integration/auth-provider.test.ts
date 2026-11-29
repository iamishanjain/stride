import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TokenResponse } from '@stride/contracts';
import { sha256Hex } from '../../src/platform/security/crypto';
import {
  DATABASE_URL,
  api,
  bearer,
  bootstrap,
  registerVerified,
  uniqueEmail,
  type Harness,
} from '../helpers/integration';

describe.skipIf(!DATABASE_URL)('Google and Apple sign-in (real PostgreSQL)', () => {
  let h: Harness;
  beforeAll(() => {
    h = bootstrap();
  });
  afterAll(async () => {
    await h.close();
  });

  const nonce = async (): Promise<string> =>
    (await api(h).post('/v1/auth/nonce')).body.nonce as string;
  const subject = (): string => `sub-${Math.random().toString(36).slice(2)}`;

  it('issues single-use nonces and stores only their hash', async () => {
    const n = await nonce();
    expect(n.length).toBeGreaterThanOrEqual(16);
    expect(
      await h.db.client.authNonce.findUnique({ where: { hash: sha256Hex(n) } }),
    ).not.toBeNull();
    expect(await h.db.client.authNonce.findUnique({ where: { hash: n } })).toBeNull();
  });

  it('creates an account on first Google sign-in, then signs the same user back in', async () => {
    const sub = subject();
    const n1 = await nonce();
    const idToken = h.google.issue({
      subject: sub,
      email: uniqueEmail('g'),
      emailVerified: true,
      nonce: n1,
      name: 'Gita',
    });
    const first = await api(h)
      .post('/v1/auth/google')
      .send({ idToken, nonce: n1, ageConfirmed18: true });
    expect(first.status).toBe(200);
    const body = TokenResponse.parse(first.body);
    expect(body.me.displayName).toBe('Gita');
    expect(body.me.emailVerified).toBe(true);

    const n2 = await nonce();
    const again = await api(h)
      .post('/v1/auth/google')
      .send({ idToken: h.google.issue({ subject: sub, nonce: n2 }), nonce: n2 });
    expect(again.status).toBe(200);
    expect(TokenResponse.parse(again.body).me.id).toBe(body.me.id);
    const consent = await h.db.client.consent.findFirst({
      where: { userId: body.me.id, kind: 'age_18' },
    });
    expect(consent).not.toBeNull();
  });

  it('asks for the 18+ confirmation first and does not burn the nonce while doing so', async () => {
    const n = await nonce();
    const idToken = h.google.issue({ subject: subject(), nonce: n });
    const refused = await api(h).post('/v1/auth/google').send({ idToken, nonce: n });
    expect(refused.status).toBe(400);
    expect(refused.body.code).toBe('age_confirmation_required');
    const retry = await api(h)
      .post('/v1/auth/google')
      .send({ idToken, nonce: n, ageConfirmed18: true });
    expect(retry.status).toBe(200);
  });

  it('a nonce works once: replaying the same sign-in fails', async () => {
    const n = await nonce();
    const idToken = h.google.issue({ subject: subject(), nonce: n });
    expect(
      (await api(h).post('/v1/auth/google').send({ idToken, nonce: n, ageConfirmed18: true }))
        .status,
    ).toBe(200);
    expect(
      (await api(h).post('/v1/auth/google').send({ idToken, nonce: n, ageConfirmed18: true }))
        .status,
    ).toBe(401);
  });

  it('rejects a token whose nonce does not match, has no nonce, or a nonce the server never issued', async () => {
    const n = await nonce();
    const other = await nonce();
    const mismatched = h.google.issue({ subject: subject(), nonce: other });
    expect(
      (
        await api(h)
          .post('/v1/auth/google')
          .send({ idToken: mismatched, nonce: n, ageConfirmed18: true })
      ).status,
    ).toBe(401);
    const missing = h.google.issue({ subject: subject() });
    expect(
      (
        await api(h)
          .post('/v1/auth/google')
          .send({ idToken: missing, nonce: n, ageConfirmed18: true })
      ).status,
    ).toBe(401);
    const invented = 'a'.repeat(32);
    const forged = h.google.issue({ subject: subject(), nonce: invented });
    expect(
      (
        await api(h)
          .post('/v1/auth/google')
          .send({ idToken: forged, nonce: invented, ageConfirmed18: true })
      ).status,
    ).toBe(401);
  });

  it('rejects an expired nonce and a token the provider does not vouch for', async () => {
    const n = await nonce();
    h.clock.advance(11 * 60_000);
    expect(
      (
        await api(h)
          .post('/v1/auth/google')
          .send({
            idToken: h.google.issue({ subject: subject(), nonce: n }),
            nonce: n,
            ageConfirmed18: true,
          })
      ).status,
    ).toBe(401);
    const fresh = await nonce();
    expect(
      (
        await api(h)
          .post('/v1/auth/google')
          .send({ idToken: `unknown-token-${'x'.repeat(30)}`, nonce: fresh, ageConfirmed18: true })
      ).status,
    ).toBe(401);
  });

  it('Apple accepts the nonce raw or SHA-256 hashed (how the iOS SDK embeds it)', async () => {
    const raw = await nonce();
    const ok1 = await api(h)
      .post('/v1/auth/apple')
      .send({
        idToken: h.apple.issue({ subject: subject(), nonce: raw }),
        nonce: raw,
        ageConfirmed18: true,
      });
    expect(ok1.status).toBe(200);
    const hashed = await nonce();
    const ok2 = await api(h)
      .post('/v1/auth/apple')
      .send({
        idToken: h.apple.issue({ subject: subject(), nonce: sha256Hex(hashed) }),
        nonce: hashed,
        ageConfirmed18: true,
      });
    expect(ok2.status).toBe(200);
  });

  it('never merges a provider identity into an existing password account with the same email', async () => {
    const victim = await registerVerified(h);
    const n = await nonce();
    const res = await api(h)
      .post('/v1/auth/google')
      .send({
        idToken: h.google.issue({
          subject: subject(),
          email: victim.email,
          emailVerified: true,
          nonce: n,
        }),
        nonce: n,
        ageConfirmed18: true,
      });
    expect(res.status).toBe(200);
    expect(res.body.me.id).not.toBe(victim.userId);
    expect(
      (
        await api(h)
          .get('/v1/me')
          .set(...bearer(res.body.accessToken as string))
      ).body.id,
    ).not.toBe(victim.userId);
  });

  it('provider sign-in is not available to the admin console', async () => {
    const n = await nonce();
    const res = await api(h)
      .post('/v1/auth/google')
      .send({
        idToken: h.google.issue({ subject: subject(), nonce: n }),
        nonce: n,
        ageConfirmed18: true,
        client: 'admin',
      });
    expect(res.status).toBe(401);
  });

  it('a suspended account cannot sign in with a provider', async () => {
    const sub = subject();
    const n = await nonce();
    const first = await api(h)
      .post('/v1/auth/google')
      .send({
        idToken: h.google.issue({ subject: sub, nonce: n }),
        nonce: n,
        ageConfirmed18: true,
      });
    await h.db.client.user.update({
      where: { id: first.body.me.id as string },
      data: { status: 'suspended' },
    });
    const n2 = await nonce();
    expect(
      (
        await api(h)
          .post('/v1/auth/google')
          .send({ idToken: h.google.issue({ subject: sub, nonce: n2 }), nonce: n2 })
      ).status,
    ).toBe(401);
  });
});
