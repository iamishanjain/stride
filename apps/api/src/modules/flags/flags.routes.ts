import { Router, type RequestHandler } from 'express';
import { UpdateFlagRequest } from '@stride/contracts';
import { validateBody } from '../../platform/http/validate';
import { requireMfa, requireRole } from '../auth/authenticate';
import type { FlagsController } from './flags.controller';
import type { FlagReader } from './flag.service';
import { requireFlag } from './require-flag';

export interface FlagRouteDeps {
  readonly controller: FlagsController;
  readonly flags: FlagReader;
  readonly authenticate: RequestHandler;
  readonly optionalAuthenticate: RequestHandler;
  readonly rateLimit: RequestHandler;
}

export function flagsRoutes(deps: FlagRouteDeps): Router {
  const router = Router();
  router.get('/flags', deps.rateLimit, deps.optionalAuthenticate, deps.controller.forClient);

  const admin = [
    deps.authenticate,
    requireRole('admin', 'superadmin'),
    requireMfa,
    requireFlag(deps.flags, 'admin.flags'),
  ];
  router.get('/admin/flags', ...admin, deps.controller.listForAdmin);
  router.put(
    '/admin/flags/:key',
    ...admin,
    validateBody(UpdateFlagRequest),
    deps.controller.update,
  );
  return router;
}
