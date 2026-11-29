import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { RateLimitedError } from '../errors/app-error';

export interface RateLimitOptions {
  readonly windowMs: number;
  readonly limit: number;
}

/**
 * Per-client-IP request limit (in memory: one instance; see docs/security/accepted-risks.md for the move to a shared store).
 * The response is the API's normal problem+json 429 with Retry-After. The limit is a ceiling for abuse, not the account
 * protection: that is the per-account lockout and the second-factor attempt limiter.
 */
export function rateLimiter(options: RateLimitOptions): RequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res, next) => {
      const retryAfter = Math.ceil(options.windowMs / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      next(new RateLimitedError('Too many requests. Slow down and try again shortly.'));
    },
  });
}
