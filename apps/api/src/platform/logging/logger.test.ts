import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger } from './logger';

describe('logger redaction', () => {
  it('censors tokens, emails and coordinates wherever they appear one level down', () => {
    const lines: string[] = [];
    const destination = new Writable({
      write(chunk: Buffer, _e, cb) {
        lines.push(chunk.toString());
        cb();
      },
    });
    const logger = createLogger({ level: 'info', destination });
    logger.info(
      { user: { email: 'a@b.com', token: 'T0KEN', latitude: 26.9, longitude: 75.8, name: 'ok' } },
      'event',
    );
    const line = lines.join('');
    expect(line).not.toMatch(/a@b\.com|T0KEN|26\.9|75\.8/);
    expect(line).toContain('[redacted]');
    expect(line).toContain('"name":"ok"');
  });
});
