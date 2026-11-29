import type { Request, RequestHandler, Response } from 'express';
import { FeatureDisabledError } from '../../platform/errors/app-error';
import { getPrincipal, readClientHints } from '../../platform/http/principal';
import type { FlagContext } from './flag.evaluator';
import type { FlagName } from './flag.registry';
import type { FlagReader } from './flag.service';

/** Builds who-is-asking from the verified principal (if any) and the client hint headers. */
export function flagContextFor(req: Request, res: Response): FlagContext {
  const principal = getPrincipal(res);
  const hints = readClientHints(req);
  return {
    userId: principal?.userId,
    role: principal?.role,
    // A verified token's client wins over a header the caller can set to anything.
    client: principal?.client ?? hints.client,
    platform: hints.platform,
    appVersion: hints.appVersion,
  };
}

/**
 * Route guard: when the flag is off for this caller the route behaves as if it did not exist (404 `feature_disabled`).
 * Put it after `authenticate` for routes that need a signed-in caller, so rules by role and user apply.
 */
export const requireFlag =
  (flags: FlagReader, name: FlagName): RequestHandler =>
  async (req, res, next) => {
    if (!(await flags.isEnabled(name, flagContextFor(req, res))))
      throw new FeatureDisabledError('This feature is not available.');
    next();
  };
