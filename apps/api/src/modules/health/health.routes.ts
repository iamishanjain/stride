import { Router } from 'express';
import type { HealthController } from './health.controller';

/** Unauthenticated and data-free: safe for load balancers and uptime monitors. */
export function healthRoutes(controller: HealthController): Router {
  const router = Router();
  router.get('/healthz', controller.liveness);
  router.get('/readyz', controller.readiness);
  return router;
}
