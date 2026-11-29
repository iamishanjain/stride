import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './env';

const base = { DATABASE_URL: 'postgresql://user:secret@localhost:5432/db' };

describe('loadConfig', () => {
  it('applies safe defaults', () => {
    const config = loadConfig({ ...base });
    expect(config).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      TRUST_PROXY: 0,
      BODY_LIMIT_BYTES: 262_144,
      isProduction: false,
    });
    expect(config.WEB_ORIGINS).toEqual([]);
  });

  it('is immutable once loaded', () => {
    const config = loadConfig({ ...base });
    expect(Object.isFrozen(config)).toBe(true);
  });

  it('refuses to start without a database url or with a non-postgres one', () => {
    expect(() => loadConfig({})).toThrow(ConfigError);
    expect(() => loadConfig({ DATABASE_URL: 'mysql://x' })).toThrow(/postgres/);
  });

  it('never echoes secret values in its error message', () => {
    try {
      loadConfig({ DATABASE_URL: 'mysql://admin:hunter2@host/db', PORT: 'abc' });
      expect.unreachable();
    } catch (error) {
      expect((error as Error).message).not.toContain('hunter2');
      expect((error as Error).message).toContain('PORT');
    }
  });

  it('rejects out-of-range numbers', () => {
    expect(() => loadConfig({ ...base, PORT: '70000' })).toThrow(/PORT/);
    expect(() => loadConfig({ ...base, BODY_LIMIT_BYTES: '5' })).toThrow(/BODY_LIMIT_BYTES/);
    expect(() => loadConfig({ ...base, TRUST_PROXY: '-1' })).toThrow(/TRUST_PROXY/);
  });

  describe('web origins', () => {
    it('parses a comma separated list of exact origins', () => {
      expect(
        loadConfig({ ...base, WEB_ORIGINS: 'http://localhost:5173, http://localhost:5174' })
          .WEB_ORIGINS,
      ).toEqual(['http://localhost:5173', 'http://localhost:5174']);
    });
    it('rejects wildcards, paths, trailing slashes and garbage', () => {
      for (const bad of [
        '*',
        'https://app.example.com/',
        'https://app.example.com/path',
        'not a url',
      ]) {
        expect(() => loadConfig({ ...base, WEB_ORIGINS: bad })).toThrow(/WEB_ORIGINS/);
      }
    });
  });

  describe('production rules', () => {
    const prod = {
      ...base,
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://u:p@db.internal:5432/stride?sslmode=require',
    };
    it('accepts a correct production configuration', () => {
      expect(loadConfig({ ...prod, WEB_ORIGINS: 'https://app.example.com' }).isProduction).toBe(
        true,
      );
    });
    it('requires TLS to the database', () => {
      expect(() =>
        loadConfig({ ...prod, DATABASE_URL: 'postgresql://u:p@db:5432/stride' }),
      ).toThrow(/TLS/);
      expect(() =>
        loadConfig({ ...prod, DATABASE_URL: 'postgresql://u:p@db:5432/stride?sslmode=disable' }),
      ).toThrow(/TLS/);
    });
    it('requires https origins', () => {
      expect(() => loadConfig({ ...prod, WEB_ORIGINS: 'http://app.example.com' })).toThrow(/https/);
    });
  });
});
