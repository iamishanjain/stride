import type { RequestHandler } from 'express';
import { RequestTimeoutError, UnsupportedMediaTypeError } from '../errors';

const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH']);

/** A request that sends a body must say it is JSON. Anything else is refused before any parsing happens. */
export const requireJsonBody: RequestHandler = (req, _res, next) => {
  const hasBody =
    Number(req.get('content-length') ?? '0') > 0 || req.get('transfer-encoding') !== undefined;
  if (BODY_METHODS.has(req.method) && hasBody && !req.is('application/json')) {
    next(new UnsupportedMediaTypeError('Content-Type must be application/json'));
    return;
  }
  next();
};

/** Aborts requests that take too long, so a stuck handler cannot hold a connection forever. */
export function requestTimeout(ms: number): RequestHandler {
  return (_req, res, next) => {
    const timer = setTimeout(() => {
      if (!res.headersSent) next(new RequestTimeoutError());
    }, ms);
    timer.unref();
    res.once('close', () => {
      clearTimeout(timer);
    });
    next();
  };
}
