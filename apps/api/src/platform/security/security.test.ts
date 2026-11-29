import { SignJWT, generateKeyPair, exportSPKI } from 'jose';
import { generate } from 'otplib';
import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret, hmacHex, randomToken, safeEqual, sha256Hex } from './crypto';
import { PasswordHasher } from './password-hasher';
import { checkPasswordStrength } from './password-policy';
import { newRecoveryCodes, normalizeRecoveryCode } from './recovery-codes';
import { Semaphore } from './semaphore';
import { TokenService, generateSigningKeyPem } from './token-service';
import { newTotpSecret, verifyTotp } from './totp';

const cheap = {
  pepper: 'pepper-0123456789abcdef-0123456789',
  memoryKib: 4096,
  timeCost: 2,
  parallelism: 1,
  maxConcurrent: 2,
};

describe('crypto helpers', () => {
  it('compares in constant time and never matches different strings', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(safeEqual('', '')).toBe(true);
  });

  it('creates unpredictable tokens and stable digests', () => {
    expect(randomToken()).not.toBe(randomToken());
    expect(randomToken(32)).toHaveLength(43);
    expect(sha256Hex('a')).toBe('ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb');
    expect(hmacHex('k1', 'ip')).not.toBe(hmacHex('k2', 'ip'));
  });

  it('encrypts secrets so that tampering, truncation and the wrong key are detected', () => {
    const key = Buffer.alloc(32, 9);
    const sealed = encryptSecret('JBSWY3DPEHPK3PXP', key);
    expect(sealed).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptSecret(sealed, key)).toBe('JBSWY3DPEHPK3PXP');
    expect(encryptSecret('x', key)).not.toBe(encryptSecret('x', key)); // fresh IV each time
    const parts = sealed.split('.');
    expect(() => decryptSecret([...parts.slice(0, 3), `${parts[3]}A`].join('.'), key)).toThrow();
    expect(() => decryptSecret(sealed, Buffer.alloc(32, 1))).toThrow();
    expect(() => decryptSecret('v1.a.b', key)).toThrow();
    expect(() => decryptSecret(`v2.${parts.slice(1).join('.')}`, key)).toThrow();
    expect(() => encryptSecret('x', Buffer.alloc(16))).toThrow(/32 bytes/);
  });
});

describe('Semaphore', () => {
  it('never runs more jobs at once than its limit', async () => {
    const gate = new Semaphore(2);
    let running = 0;
    let peak = 0;
    await Promise.all(
      Array.from({ length: 8 }, () =>
        gate.run(async () => {
          running += 1;
          peak = Math.max(peak, running);
          await new Promise((resolve) => setTimeout(resolve, 5));
          running -= 1;
        }),
      ),
    );
    expect(peak).toBe(2);
  });

  it('releases the slot when a job throws', async () => {
    const gate = new Semaphore(1);
    await expect(gate.run(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    await expect(gate.run(() => Promise.resolve('ok'))).resolves.toBe('ok');
  });
});

describe('PasswordHasher (Argon2id + pepper)', () => {
  const hasher = new PasswordHasher(cheap);

  it('produces an Argon2id hash that verifies only the right password', async () => {
    const hash = await hasher.hash('correct horse battery staple');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=4096,t=2,p=1\$/);
    expect(await hasher.verify(hash, 'correct horse battery staple')).toBe(true);
    expect(await hasher.verify(hash, 'correct horse battery stapl')).toBe(false);
    expect(await hasher.verify(hash, '')).toBe(false);
  });

  it('salts every hash', async () => {
    expect(await hasher.hash('same password 123')).not.toBe(await hasher.hash('same password 123'));
  });

  it('a different pepper cannot verify the hash: a stolen database alone is not enough', async () => {
    const hash = await hasher.hash('secret password 12345');
    const other = new PasswordHasher({ ...cheap, pepper: 'another-pepper-0123456789abcdef-xyz' });
    expect(await other.verify(hash, 'secret password 12345')).toBe(false);
  });

  it('treats visually identical Unicode as the same password (NFKC)', async () => {
    const hash = await hasher.hash('ｐａｓｓｗｏｒｄ-full-width-1'); // full-width letters
    expect(await hasher.verify(hash, 'password-full-width-1')).toBe(true);
  });

  it('asks for a re-hash only when the stored hash is weaker than the current settings', async () => {
    const hash = await hasher.hash('upgrade me please 1');
    expect(hasher.needsRehash(hash)).toBe(false);
    expect(new PasswordHasher({ ...cheap, memoryKib: 8192 }).needsRehash(hash)).toBe(true);
    expect(new PasswordHasher({ ...cheap, timeCost: 3 }).needsRehash(hash)).toBe(true);
  });

  it('a malformed stored hash is simply "wrong password", never an error', async () => {
    expect(await hasher.verify('not-a-hash', 'whatever')).toBe(false);
    expect(await hasher.verify('', 'whatever')).toBe(false);
  });

  it('does real work for a user that does not exist, and always says no', async () => {
    expect(await hasher.verifyAgainstDummy('anything at all 1')).toBe(false);
  });
});

describe('password policy', () => {
  it('rejects guessable passwords even when they are long', () => {
    for (const weak of ['passwordpassword', '123456789012', 'qwertyuiopasdf', 'aaaaaaaaaaaaaaaa']) {
      expect(checkPasswordStrength(weak, {}).ok).toBe(false);
    }
  });

  it('accepts a long unpredictable passphrase with no special characters', () => {
    expect(checkPasswordStrength('violet trampoline hedgehog sunrise', {}).ok).toBe(true);
  });

  it('rejects passwords built from the user’s own details', () => {
    expect(
      checkPasswordStrength('ishanjain2024ishan', {
        email: 'ishan.jain@example.com',
        displayName: 'Ishan Jain',
      }).ok,
    ).toBe(false);
    expect(
      checkPasswordStrength('ishan.jain@example.com', { email: 'ishan.jain@example.com' }).ok,
    ).toBe(false);
  });
});

describe('TokenService', async () => {
  const pem = await generateSigningKeyPem();
  const base = {
    privateKeyPem: pem,
    keyId: 'k1',
    issuer: 'https://api.test',
    audience: 'stride',
    accessTtlSeconds: 600,
    challengeTtlSeconds: 300,
  };
  const tokens = new TokenService(base);
  const claims = {
    userId: '0190a8c0-6d3a-7c1e-9b44-3f2f2c9d1a11',
    sessionId: '0190a8c0-6d3a-7c1e-9b44-3f2f2c9d1a22',
    client: 'mobile' as const,
    amr: ['pwd'],
  };

  it('round-trips access tokens and carries no role or email', async () => {
    const token = await tokens.signAccess(claims);
    expect(await tokens.verifyAccess(token)).toEqual(claims);
    const payload = JSON.parse(
      Buffer.from(token.split('.')[1] ?? '', 'base64url').toString(),
    ) as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual([
      'amr',
      'aud',
      'cl',
      'exp',
      'iat',
      'iss',
      'jti',
      'sid',
      'sub',
    ]);
  });

  it('rejects tampered, truncated and garbage tokens', async () => {
    const token = await tokens.signAccess(claims);
    const [h, p, s] = token.split('.') as [string, string, string];
    expect(await tokens.verifyAccess(`${h}.${p}x.${s}`)).toBeNull();
    expect(await tokens.verifyAccess(`${h}.${p}`)).toBeNull();
    expect(await tokens.verifyAccess(token.slice(0, -4))).toBeNull();
    expect(await tokens.verifyAccess('')).toBeNull();
    expect(await tokens.verifyAccess('a.b.c')).toBeNull();
  });

  it('rejects a token signed by a different key', async () => {
    const attacker = new TokenService({ ...base, privateKeyPem: await generateSigningKeyPem() });
    expect(await tokens.verifyAccess(await attacker.signAccess(claims))).toBeNull();
  });

  it('rejects "alg: none"', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'at+jwt', kid: 'k1' })).toString(
      'base64url',
    );
    const body = Buffer.from(
      JSON.stringify({
        sub: claims.userId,
        sid: claims.sessionId,
        cl: 'mobile',
        amr: ['pwd'],
        iss: base.issuer,
        aud: base.audience,
        exp: 4_102_444_800,
      }),
    ).toString('base64url');
    expect(await tokens.verifyAccess(`${header}.${body}.`)).toBeNull();
  });

  it('rejects HS256 tokens, the classic key-confusion attack (public key used as an HMAC secret)', async () => {
    const { publicKey } = await generateKeyPair('ES256', { extractable: true });
    const spki = await exportSPKI(publicKey);
    const forged = await new SignJWT({ sid: claims.sessionId, cl: 'mobile', amr: ['pwd'] })
      .setProtectedHeader({ alg: 'HS256', kid: 'k1', typ: 'at+jwt' })
      .setSubject(claims.userId)
      .setIssuer(base.issuer)
      .setAudience(base.audience)
      .setExpirationTime('10m')
      .sign(new TextEncoder().encode(spki));
    expect(await tokens.verifyAccess(forged)).toBeNull();
  });

  it('rejects expired tokens, wrong issuer, wrong audience, unknown key id and the wrong token type', async () => {
    const key = await import('node:crypto').then((c) => c.createPrivateKey(pem));
    const sign = (over: { exp?: string; iss?: string; aud?: string; kid?: string; typ?: string }) =>
      new SignJWT({ sid: claims.sessionId, cl: 'mobile', amr: ['pwd'] })
        .setProtectedHeader({ alg: 'ES256', kid: over.kid ?? 'k1', typ: over.typ ?? 'at+jwt' })
        .setSubject(claims.userId)
        .setIssuer(over.iss ?? base.issuer)
        .setAudience(over.aud ?? base.audience)
        .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
        .setExpirationTime(over.exp ?? '10m')
        .sign(key);
    expect(await tokens.verifyAccess(await sign({}))).not.toBeNull(); // control: a correct token passes
    expect(await tokens.verifyAccess(await sign({ exp: '-1h' }))).toBeNull();
    expect(await tokens.verifyAccess(await sign({ iss: 'https://evil.example' }))).toBeNull();
    expect(await tokens.verifyAccess(await sign({ aud: 'someone-else' }))).toBeNull();
    expect(await tokens.verifyAccess(await sign({ kid: 'unknown' }))).toBeNull();
    expect(await tokens.verifyAccess(await sign({ typ: 'JWT' }))).toBeNull();
  });

  it('a challenge token is not an access token and vice versa', async () => {
    const challenge = await tokens.signChallenge({
      userId: claims.userId,
      purpose: 'mfa_challenge',
      client: 'admin',
      amr: ['pwd'],
    });
    expect(await tokens.verifyAccess(challenge)).toBeNull();
    expect(await tokens.verifyChallenge(await tokens.signAccess(claims))).toBeNull();
    expect(await tokens.verifyChallenge(challenge)).toMatchObject({
      userId: claims.userId,
      purpose: 'mfa_challenge',
      client: 'admin',
    });
  });

  it('keeps accepting tokens from a retired key during rotation, and nothing else', async () => {
    const oldPem = await generateSigningKeyPem();
    const retired = new TokenService({ ...base, privateKeyPem: oldPem, keyId: 'old' });
    const oldToken = await retired.signAccess(claims);
    const { createPrivateKey, createPublicKey } = await import('node:crypto');
    const oldPublic = createPublicKey(createPrivateKey(oldPem))
      .export({ type: 'spki', format: 'pem' })
      .toString();
    const rotated = new TokenService({ ...base, extraPublicKeys: { old: oldPublic } });
    expect(await rotated.verifyAccess(oldToken)).not.toBeNull();
    expect(await tokens.verifyAccess(oldToken)).toBeNull(); // a service without the retired key refuses it
  });
});

describe('TOTP', () => {
  const secret = newTotpSecret();
  const now = Date.UTC(2026, 5, 1, 12, 0, 10);

  it('accepts the current code and rejects a wrong one', async () => {
    const code = await generate({ secret, epoch: Math.floor(now / 1000) });
    const result = await verifyTotp(secret, code, now, null);
    expect(result.valid).toBe(true);
    expect(
      (await verifyTotp(secret, code === '000000' ? '111111' : '000000', now, null)).valid,
    ).toBe(false);
  });

  it('every code works once: replaying it, or any older one, is refused', async () => {
    const code = await generate({ secret, epoch: Math.floor(now / 1000) });
    const first = await verifyTotp(secret, code, now, null);
    expect(first.valid).toBe(true);
    const step = first.valid ? first.step : 0;
    expect((await verifyTotp(secret, code, now, step)).valid).toBe(false);
    const previous = await generate({ secret, epoch: Math.floor(now / 1000) - 30 });
    expect((await verifyTotp(secret, previous, now, step)).valid).toBe(false);
  });

  it('tolerates one step of clock drift but not more', async () => {
    const drift1 = await generate({ secret, epoch: Math.floor(now / 1000) - 30 });
    expect((await verifyTotp(secret, drift1, now, null)).valid).toBe(true);
    const drift3 = await generate({ secret, epoch: Math.floor(now / 1000) - 90 });
    expect((await verifyTotp(secret, drift3, now, null)).valid).toBe(false);
  });
});

describe('recovery codes', () => {
  it('are ten, unique, easy to type and normalised case-insensitively', () => {
    const codes = newRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(/^[A-HJKMNP-Z2-9]{5}-[A-HJKMNP-Z2-9]{5}$/);
    expect(normalizeRecoveryCode(' abcde-fghjk ')).toBe('ABCDE-FGHJK');
  });
});
