import { Writable } from 'node:stream';
import type { Express } from 'express';
import { createApp } from '../../src/app';
import { loadConfig, type Config } from '../../src/config/env';
import { HealthService } from '../../src/modules/health/health.service';
import type { DatabaseHealth } from '../../src/platform/db/database';
import { createLogger } from '../../src/platform/logging/logger';

export const TEST_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://user:secret@localhost:5432/stride_test',
  WEB_ORIGINS: 'https://app.example.com',
  LOG_LEVEL: 'silent',
};

export class FakeDatabase implements DatabaseHealth {
  constructor(public behaviour: 'up' | 'down' | 'hang' = 'up') {}
  async ping(): Promise<void> {
    if (this.behaviour === 'down')
      throw new Error('connect ECONNREFUSED 10.0.0.5:5432 password=hunter2');
    if (this.behaviour === 'hang') await new Promise<void>(() => undefined);
  }
}

export interface TestApp {
  readonly app: Express;
  readonly config: Config;
  readonly database: FakeDatabase;
  /** Everything the logger wrote, one JSON object per entry. */
  readonly logLines: string[];
}

export function buildTestApp(env: NodeJS.ProcessEnv = {}): TestApp {
  const config = loadConfig({ ...TEST_ENV, ...env });
  const database = new FakeDatabase();
  const logLines: string[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      logLines.push(chunk.toString());
      callback();
    },
  });
  const logger = createLogger({ level: env.LOG_LEVEL ?? 'info', destination });
  const app = createApp({
    config,
    logger,
    healthService: new HealthService(database, config.READINESS_TIMEOUT_MS),
  });
  return { app, config, database, logLines };
}
