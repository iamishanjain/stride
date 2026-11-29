import type { Express } from 'express';
import { createApp } from './app';
import { createV1 } from './modules/v1.module';
import { LogEmailSender } from './platform/email/email-sender';
import { SesEmailSender } from './platform/email/ses-email-sender';
import { AppleVerifier } from './platform/identity/apple-verifier';
import { GoogleVerifier } from './platform/identity/google-verifier';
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
  const email =
    config.EMAIL_DRIVER === 'ses'
      ? new SesEmailSender(config.SES_REGION, config.EMAIL_FROM)
      : new LogEmailSender(logger);
  const { router: v1 } = createV1({
    config,
    logger,
    uow: database,
    email,
    verifiers: {
      google: new GoogleVerifier(config.GOOGLE_CLIENT_IDS),
      apple: new AppleVerifier(config.APPLE_CLIENT_IDS),
    },
  });
  const app = createApp({ config, logger, healthService, v1 });
  return {
    app,
    logger,
    shutdown: async () => {
      await database.close();
    },
  };
}
