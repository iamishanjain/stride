import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DATABASE_URL,
  OTHER_PASSWORD,
  api,
  bootstrap,
  registerVerified,
  uniqueEmail,
  type Harness,
} from '../helpers/integration';

const median = (values: number[]): number =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/**
 * Account enumeration through timing: if an unknown email answered much faster than a known one (because it skipped the
 * Argon2 verification), an attacker could list registered emails. Both paths must cost about the same.
 * Uses a realistic hashing cost so the comparison is dominated by Argon2, not by database round trips.
 */
describe.skipIf(!DATABASE_URL)('login timing equalisation (real PostgreSQL)', () => {
  let h: Harness;
  beforeAll(() => {
    h = bootstrap({ env: { ARGON2_MEMORY_KIB: '19456', ARGON2_TIME_COST: '2' } });
  });
  afterAll(async () => {
    await h.close();
  });

  it('an unknown email takes about as long as a wrong password for a real account', async () => {
    const account = await registerVerified(h);
    const time = async (email: string): Promise<number> => {
      const start = performance.now();
      const res = await api(h).post('/v1/auth/login').send({ email, password: OTHER_PASSWORD });
      expect(res.status).toBe(401);
      return performance.now() - start;
    };
    await time(account.email); // warm up (module loading, connection)
    await time(uniqueEmail('warm'));
    const known: number[] = [];
    const unknown: number[] = [];
    for (let i = 0; i < 8; i += 1) {
      known.push(await time(account.email));
      unknown.push(await time(uniqueEmail('ghost')));
      // reset the failure counter so the known path never switches to the locked-account path mid-measurement
      await h.db.client.passwordCredential.update({
        where: { userId: account.userId },
        data: { failedAttempts: 0, lockedUntil: null },
      });
    }
    const ratio = median(unknown) / median(known);
    // measured ~1.0 (before equalisation an unknown email was ~0.5x); the margin absorbs noisy CI machines
    expect(ratio).toBeGreaterThan(0.75);
    expect(ratio).toBeLessThan(1.35);
  });
});
