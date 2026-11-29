import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ProblemDetails } from '@stride/contracts';
import { DATABASE_URL, api, bootstrap, type Harness } from '../helpers/integration';

describe.skipIf(!DATABASE_URL)('rate limiting and response hygiene (real PostgreSQL)', () => {
  let h: Harness;
  beforeAll(() => {
    h = bootstrap({
      rateLimits: {
        general: { windowMs: 60_000, limit: 100_000 },
        credential: { windowMs: 60_000, limit: 3 },
      },
    });
  });
  afterAll(async () => {
    await h.close();
  });

  it('throttles credential endpoints per client with a problem+json 429 and Retry-After', async () => {
    const attempt = () =>
      api(h)
        .post('/v1/auth/login')
        .send({ email: 'nobody@example.com', password: 'whatever whatever' });
    for (let i = 0; i < 3; i += 1) expect((await attempt()).status).toBe(401);
    const limited = await attempt();
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBeDefined();
    expect(limited.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(ProblemDetails.parse(limited.body).code).toBe('rate_limited');
  });

  it('every response carries the security headers and is uncacheable', async () => {
    const res = await api(h).get('/v1/flags');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('CORS allows only the configured web origins, with the headers the web apps need', async () => {
    const allowed = await api(h)
      .options('/v1/auth/refresh')
      .set('Origin', 'https://app.example.com')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'x-stride-csrf');
    expect(allowed.headers['access-control-allow-origin']).toBe('https://app.example.com');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');
    expect(allowed.headers['access-control-allow-headers']).toMatch(/x-stride-csrf/i);
    const evil = await api(h)
      .options('/v1/auth/refresh')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'POST');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('errors never leak internals', async () => {
    // a route on the general limiter, so the login limit exhausted above does not interfere
    const res = await api(h).post('/v1/auth/refresh').send({ refreshToken: 'short' });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toMatch(/prisma|postgres|node_modules|at .*\.ts|stack/i);
  });
});
