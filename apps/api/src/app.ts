import express, { type Express, type Router } from 'express';
import pinoHttp from 'pino-http';
import type { Config } from './config/env';
import { HealthController } from './modules/health/health.controller';
import { healthRoutes } from './modules/health/health.routes';
import type { HealthService } from './modules/health/health.service';
import { errorHandler, notFound } from './platform/http/error-handler';
import { requestGuards } from './platform/http/index';
import { getRequestId, requestId } from './platform/http/request-id';
import { corsPolicy, securityHeaders } from './platform/http/security';
import type { Logger } from './platform/logging/logger';

export interface AppDependencies {
  readonly config: Config;
  readonly logger: Logger;
  readonly healthService: HealthService;
  /** The versioned API, built by `createV1`. Omitted in tests that only need health and the platform. */
  readonly v1?: Router;
}

/**
 * Builds the Express app. It has no side effects (it does not listen or connect), so tests can create as many as they like.
 * Middleware order matters: id and headers first, then logging, CORS, guards and body parsing, then routes, then errors.
 */
export function createApp({ config, logger, healthService, v1 }: AppDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  app.disable('etag');
  app.set('trust proxy', config.TRUST_PROXY);

  app.use(requestId);
  app.use(...securityHeaders());
  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => getRequestId(res),
      // Log the path only: query strings can carry identifiers.
      serializers: {
        req: (req: { method: string; url: string; id: unknown }) => ({
          id: req.id,
          method: req.method,
          url: req.url.split('?')[0],
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      customLogLevel: (_req, res, error) =>
        error || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
    }),
  );
  app.use(corsPolicy(config));
  app.use(...requestGuards(config));

  app.use(healthRoutes(new HealthController(healthService)));
  if (v1) app.use('/v1', v1);

  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}
