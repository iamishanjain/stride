import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import type { Logger } from '../logging/logger';
import {
  AppError,
  InternalError,
  InvalidJsonError,
  NotFoundError,
  PayloadTooLargeError,
  UnsupportedMediaTypeError,
  ValidationError,
  toProblem,
} from '../errors';
import { getRequestId } from './request-id';

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new NotFoundError());
};

interface HttpLikeError {
  readonly type?: unknown;
  readonly status?: unknown;
}

/** Turns anything thrown into one of our own errors. Unknown errors become a generic 500 and are logged. */
export function normalizeError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof ZodError) {
    return new ValidationError(
      undefined,
      error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    );
  }
  const http = error as HttpLikeError | null;
  // Errors raised by the body parser carry a `type`.
  if (typeof http === 'object' && http !== null) {
    if (http.type === 'entity.too.large') return new PayloadTooLargeError();
    if (http.type === 'entity.parse.failed') return new InvalidJsonError();
    if (http.type === 'charset.unsupported' || http.type === 'encoding.unsupported')
      return new UnsupportedMediaTypeError();
  }
  return new InternalError();
}

/**
 * The single place errors become responses: RFC 9457 `application/problem+json`, whitelisted fields only.
 * 5xx errors are logged with the full error; clients never see messages, stacks or database details.
 */
export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const appError = normalizeError(error);
    const requestId = getRequestId(res);
    if (appError.status >= 500) logger.error({ err: error, requestId }, 'request failed');
    res
      .status(appError.status)
      .type('application/problem+json')
      .json(toProblem(appError, requestId));
  };
}
