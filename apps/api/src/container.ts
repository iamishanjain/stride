import type { Express } from 'express';
import { createApp } from './app';
import type { Config } from './config/env';
import { HealthService } from './modules/health/health.service';
import { createPrismaDatabase } from './platform/db/prisma';
import { createLogger, type Logger } from './platform/logging/logger';

export interface Container {
  readonly app: Express;
  readonly logger: Logger;
  readonly shutdown: () => Promise<void>;
}

/**
 * Composition root: the only place concrete classes are created and wired together.
 * Everything else receives its dependencies through constructors, so tests can substitute fakes.
 */
export function buildContainer(config: Config): Container {
  const logger = createLogger({ level: config.LOG_LEVEL });
  const database = createPrismaDatabase(config, logger);
  const healthService = new HealthService(database, config.READINESS_TIMEOUT_MS);
  const app = createApp({ config, logger, healthService });
  return {
    app,
    logger,
    shutdown: async () => {
      await database.close();
    },
  };
}
