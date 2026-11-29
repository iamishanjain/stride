import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FlagsResponse } from '@stride/contracts';
import { FLAG_NAMES, FLAGS } from '../../src/modules/flags/flag.registry';
import {
  DATABASE_URL,
  adminSession,
  api,
  bearer,
  bootstrap,
  createAdmin,
  login,
  registerVerified,
  type Harness,
} from '../helpers/integration';

const rules = (over: Record<string, unknown> = {}) => ({
  enabled: true,
  rolloutPercent: 100,
  allowClients: [],
  allowPlatforms: [],
  allowRoles: [],
  minAppVersion: null,
  allowUserIds: [],
  denyUserIds: [],
  note: null,
  ...over,
});

describe.skipIf(!DATABASE_URL)('feature flags (real PostgreSQL)', () => {
  let h: Harness;
  let adminToken: string;
  beforeAll(async () => {
    // FLAG_CACHE_SECONDS=0 so a change made by one request is visible to the next, as it is on the instance that saved it
    h = bootstrap({ env: { FLAG_CACHE_SECONDS: '0' } });
    adminToken = (await adminSession(h, await createAdmin(h))).accessToken;
  });
  afterAll(async () => {
    await h.close();
  });
  beforeEach(async () => {
    await h.db.client.featureFlag.deleteMany();
  });

  const put = (key: string, body: Record<string, unknown>) =>
    api(h)
      .put(`/v1/admin/flags/${key}`)
      .set(...bearer(adminToken))
      .send(body);

  it('GET /v1/flags is public and returns only the flags marked for clients, with the code defaults', async () => {
    const res = await api(h).get('/v1/flags');
    expect(res.status).toBe(200);
    const body = FlagsResponse.parse(res.body);
    const exposed = FLAG_NAMES.filter((name) => FLAGS[name].exposeToClients);
    expect(Object.keys(body.flags).sort()).toEqual([...exposed].sort());
    expect(body.flags['auth.google']).toBe(true); // default on
    expect(body.flags['challenges.enabled']).toBe(false); // later-phase features default off
    expect(body.flags['admin.flags']).toBeUndefined(); // server-only flags are never revealed
  });

  it('an unknown or future flag in the database is never reported and never turns anything on', async () => {
    await h.db.client.featureFlag.create({ data: { key: 'made.up_flag', enabled: true } });
    const body = FlagsResponse.parse((await api(h).get('/v1/flags')).body);
    expect(body.flags['made.up_flag']).toBeUndefined();
  });

  it('turning a sign-in method off hides it from the apps and the endpoint behaves as if it does not exist', async () => {
    expect(
      (
        await put(
          'auth.apple',
          rules({ enabled: false, note: 'cert expired', reason: 'Apple key rotation' }),
        )
      ).status,
    ).toBe(204);
    expect(
      ((await api(h).get('/v1/flags')).body as { flags: Record<string, boolean> }).flags[
        'auth.apple'
      ],
    ).toBe(false);
    const res = await api(h)
      .post('/v1/auth/apple')
      .send({ idToken: 'x'.repeat(30), nonce: 'n'.repeat(20) });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('feature_disabled');
    // a different method is unaffected
    expect(
      ((await api(h).get('/v1/flags')).body as { flags: Record<string, boolean> }).flags[
        'auth.google'
      ],
    ).toBe(true);
  });

  it('the sign-up kill switch stops registration but not sign-in', async () => {
    const account = await registerVerified(h);
    await put('auth.registration', rules({ enabled: false, reason: 'abuse wave' }));
    const reg = await api(h)
      .post('/v1/auth/register')
      .send({
        email: 'new@example.com',
        password: 'violet trampoline hedgehog sunrise',
        displayName: 'N',
        ageConfirmed18: true,
      });
    expect(reg.status).toBe(404);
    expect((await login(h, account)).accessToken).toBeTruthy();
  });

  it('targets by client and platform using the headers the apps send', async () => {
    await put(
      'challenges.enabled',
      rules({ allowClients: ['mobile'], allowPlatforms: ['ios'], reason: 'ios beta' }),
    );
    const flag = async (headers: Record<string, string>) =>
      ((await api(h).get('/v1/flags').set(headers)).body as { flags: Record<string, boolean> })
        .flags['challenges.enabled'];
    expect(await flag({ 'X-Stride-Client': 'mobile', 'X-Stride-Platform': 'ios' })).toBe(true);
    expect(await flag({ 'X-Stride-Client': 'mobile', 'X-Stride-Platform': 'android' })).toBe(false);
    expect(await flag({ 'X-Stride-Client': 'dashboard', 'X-Stride-Platform': 'web' })).toBe(false);
    expect(await flag({})).toBe(false);
  });

  it('gates by minimum app version, compared numerically', async () => {
    await put('sync.activities', rules({ minAppVersion: '1.10.0', reason: 'needs new client' }));
    const flag = async (v?: string) =>
      (
        (
          await api(h)
            .get('/v1/flags')
            .set(v ? { 'X-Stride-App-Version': v } : {})
        ).body as { flags: Record<string, boolean> }
      ).flags['sync.activities'];
    expect(await flag('1.9.9')).toBe(false);
    expect(await flag('1.10.0')).toBe(true);
    expect(await flag('2.0')).toBe(true);
    expect(await flag()).toBe(false);
    expect(await flag('not-a-version')).toBe(false); // a malformed header is ignored, not trusted
  });

  it('applies per-user rules to a signed-in caller: allow-list and deny-list', async () => {
    const lucky = await registerVerified(h);
    const blocked = await registerVerified(h);
    const luckySession = await login(h, lucky);
    const blockedSession = await login(h, blocked);
    await put(
      'social.feed',
      rules({
        enabled: true,
        rolloutPercent: 0,
        allowUserIds: [lucky.userId],
        reason: 'internal dogfood',
      }),
    );
    const read = async (token: string) =>
      (
        (
          await api(h)
            .get('/v1/flags')
            .set(...bearer(token))
        ).body as { flags: Record<string, boolean> }
      ).flags['social.feed'];
    expect(await read(luckySession.accessToken)).toBe(true);
    expect(await read(blockedSession.accessToken)).toBe(false);
    expect(
      ((await api(h).get('/v1/flags')).body as { flags: Record<string, boolean> }).flags[
        'social.feed'
      ],
    ).toBe(false); // anonymous

    await put(
      'social.feed',
      rules({ enabled: true, denyUserIds: [blocked.userId], reason: 'open to all but one' }),
    );
    expect(await read(blockedSession.accessToken)).toBe(false);
    expect(await read(luckySession.accessToken)).toBe(true);
  });

  it('an invalid or expired bearer on the public endpoint is simply treated as anonymous', async () => {
    const res = await api(h)
      .get('/v1/flags')
      .set('Authorization', 'Bearer garbage.garbage.garbage');
    expect(res.status).toBe(200);
  });

  it('every change is validated, needs a reason, and is audited', async () => {
    expect((await put('auth.google', rules({}))).status).toBe(400); // no reason
    expect((await put('auth.google', rules({ reason: 'x' }))).status).toBe(400); // reason too short
    expect(
      (await put('auth.google', rules({ rolloutPercent: 101, reason: 'too high' }))).status,
    ).toBe(400);
    expect(
      (await put('auth.google', rules({ allowRoles: ['root'], reason: 'bad role' }))).status,
    ).toBe(400);
    expect(
      (await put('auth.google', { ...rules({ reason: 'extra' }), isAdmin: true })).status,
    ).toBe(400); // unknown field
    expect((await put('does.not_exist', rules({ reason: 'unknown flag' }))).status).toBe(404);
    expect(
      (await put('auth.google', rules({ rolloutPercent: 50, reason: 'half rollout' }))).status,
    ).toBe(204);

    const audit = await h.db.client.auditLog.findFirstOrThrow({
      where: { action: 'flag.update', entityId: 'auth.google' },
      orderBy: { at: 'desc' },
    });
    expect(audit.reason).toBe('half rollout');
    expect(audit.actorRole).toBe('admin');
    expect(audit.ipHash).toMatch(/^[0-9a-f]{64}$/); // a keyed hash, not an address
    const listed = await api(h)
      .get('/v1/admin/flags')
      .set(...bearer(adminToken));
    const google = (
      listed.body.flags as { key: string; rules: { rolloutPercent: number } | null }[]
    ).find((flag) => flag.key === 'auth.google');
    expect(google?.rules?.rolloutPercent).toBe(50);
  });

  it('normal users cannot read or change flags', async () => {
    const user = await registerVerified(h);
    const { accessToken } = await login(h, user);
    expect(
      (
        await api(h)
          .get('/v1/admin/flags')
          .set(...bearer(accessToken))
      ).status,
    ).toBe(403);
    expect(
      (
        await api(h)
          .put('/v1/admin/flags/auth.google')
          .set(...bearer(accessToken))
          .send(rules({ reason: 'hack attempt' }))
      ).status,
    ).toBe(403);
    expect(
      (
        await api(h)
          .put('/v1/admin/flags/auth.google')
          .send(rules({ reason: 'hack attempt' }))
      ).status,
    ).toBe(401);
  });
});
