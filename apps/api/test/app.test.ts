import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ProblemDetails, ReadinessResponse } from '@stride/contracts';
import { buildTestApp } from './helpers/build-test-app';

describe('health', () => {
  it('GET /healthz is alive and says nothing else', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/healthz');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('GET /readyz is ready when the database answers', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/readyz');
    expect(res.status).toBe(200);
    expect(ReadinessResponse.parse(res.body)).toEqual({
      status: 'ready',
      checks: { database: 'up' },
    });
  });

  it('GET /readyz is 503 when the database is down, without leaking why', async () => {
    const t = buildTestApp();
    t.database.behaviour = 'down';
    const res = await request(t.app).get('/readyz');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'unavailable', checks: { database: 'down' } });
    expect(JSON.stringify(res.body)).not.toMatch(/ECONNREFUSED|hunter2|10\.0\.0\.5/);
  });

  it('GET /readyz gives up on a hanging database instead of hanging too', async () => {
    const t = buildTestApp({ READINESS_TIMEOUT_MS: '100' });
    t.database.behaviour = 'hang';
    const res = await request(t.app).get('/readyz');
    expect(res.status).toBe(503);
  });
});

describe('errors', () => {
  it('unknown routes return a problem+json 404', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.type).toBe('application/problem+json');
    const problem = ProblemDetails.parse(res.body);
    expect(problem).toMatchObject({ status: 404, code: 'not_found' });
    expect(problem.requestId).toBe(res.get('x-request-id'));
  });

  it('malformed JSON is a 400, not a stack trace', async () => {
    const { app } = buildTestApp();
    const res = await request(app)
      .post('/healthz')
      .set('content-type', 'application/json')
      .send('{"a":');
    expect(res.status).toBe(400);
    expect(ProblemDetails.parse(res.body).code).toBe('invalid_json');
    expect(res.text).not.toMatch(/SyntaxError|at .*node_modules/);
  });

  it('oversized bodies are refused with 413', async () => {
    const { app } = buildTestApp({ BODY_LIMIT_BYTES: '1024' });
    const res = await request(app)
      .post('/healthz')
      .set('content-type', 'application/json')
      .send(JSON.stringify({ big: 'x'.repeat(5000) }));
    expect(res.status).toBe(413);
    expect(ProblemDetails.parse(res.body).code).toBe('payload_too_large');
  });

  it('bodies that are not JSON are refused with 415', async () => {
    const { app } = buildTestApp();
    const res = await request(app).post('/healthz').set('content-type', 'text/plain').send('hello');
    expect(res.status).toBe(415);
    expect(ProblemDetails.parse(res.body).code).toBe('unsupported_media_type');
  });

  it('form posts are not parsed at all', async () => {
    const { app } = buildTestApp();
    const res = await request(app).post('/healthz').type('form').send('a=1');
    expect(res.status).toBe(415);
  });
});

describe('request ids', () => {
  it('creates one when the caller sends none', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/healthz');
    expect(res.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('reuses a well-formed id from the caller', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/healthz').set('x-request-id', 'trace_abc-12345');
    expect(res.get('x-request-id')).toBe('trace_abc-12345');
  });

  it('replaces a malicious id (log injection, oversized, header tricks)', async () => {
    const { app } = buildTestApp();
    for (const bad of ['a b c d e f g h', 'x'.repeat(200), 'short', '<script>alert(1)</script>']) {
      const res = await request(app).get('/healthz').set('x-request-id', bad);
      expect(res.get('x-request-id')).not.toBe(bad);
      expect(res.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
    }
  });
});

describe('security headers', () => {
  it('sets the hardening headers and hides the framework', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/healthz');
    expect(res.get('x-powered-by')).toBeUndefined();
    expect(res.get('x-content-type-options')).toBe('nosniff');
    expect(res.get('strict-transport-security')).toMatch(/max-age=31536000/);
    expect(res.get('content-security-policy')).toBe("default-src 'none';frame-ancestors 'none'");
    expect(res.get('x-frame-options')).toBe('DENY');
    expect(res.get('referrer-policy')).toBe('no-referrer');
    expect(res.get('cache-control')).toBe('no-store');
    expect(res.get('etag')).toBeUndefined();
  });

  it('errors carry the same headers', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/nope');
    expect(res.get('x-content-type-options')).toBe('nosniff');
    expect(res.get('cache-control')).toBe('no-store');
  });
});

describe('cors', () => {
  it('allows only the configured web origin, with credentials', async () => {
    const { app } = buildTestApp({ WEB_ORIGINS: 'https://app.example.com' });
    const ok = await request(app).get('/healthz').set('origin', 'https://app.example.com');
    expect(ok.get('access-control-allow-origin')).toBe('https://app.example.com');
    expect(ok.get('access-control-allow-credentials')).toBe('true');
  });

  it('gives any other origin nothing', async () => {
    const { app } = buildTestApp({ WEB_ORIGINS: 'https://app.example.com' });
    for (const origin of [
      'https://evil.example.com',
      'https://app.example.com.evil.com',
      'null',
      'http://app.example.com',
    ]) {
      const res = await request(app).get('/healthz').set('origin', origin);
      expect(res.get('access-control-allow-origin')).toBeUndefined();
    }
  });

  it('sends no CORS headers at all when no origins are configured', async () => {
    const { app } = buildTestApp({ WEB_ORIGINS: '' });
    const res = await request(app).get('/healthz').set('origin', 'https://app.example.com');
    expect(res.get('access-control-allow-origin')).toBeUndefined();
  });

  it('answers a preflight only for the allowed origin and limits methods and headers', async () => {
    const { app } = buildTestApp({ WEB_ORIGINS: 'https://app.example.com' });
    const res = await request(app)
      .options('/healthz')
      .set('origin', 'https://app.example.com')
      .set('access-control-request-method', 'DELETE');
    expect(res.get('access-control-allow-methods')).toBe('GET,POST,PUT,PATCH,DELETE');
    expect(res.get('access-control-allow-headers')).toContain('Authorization');
  });
});

describe('logging', () => {
  it('never writes credentials or the query string to the log', async () => {
    const t = buildTestApp({ LOG_LEVEL: 'info' });
    await request(t.app)
      .get('/healthz?token=SECRETQUERY&email=a@b.com')
      .set('authorization', 'Bearer SECRETTOKEN')
      .set('cookie', 'refresh=SECRETCOOKIE');
    const logs = t.logLines.join('\n');
    expect(logs).not.toMatch(/SECRETTOKEN|SECRETCOOKIE|SECRETQUERY|a@b\.com/);
    expect(logs).toContain('/healthz');
  });
});
