import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

declare module 'express-serve-static-core' {
  interface Locals {
    requestId?: string;
  }
}

const SAFE_ID = /^[A-Za-z0-9_-]{8,64}$/;

/** Reuses a well-formed `X-Request-Id` from the caller (so a trace can span services) or creates one. */
export const requestId: RequestHandler = (req, res, next) => {
  const incoming = req.get('x-request-id');
  const id = incoming !== undefined && SAFE_ID.test(incoming) ? incoming : randomUUID();
  res.locals.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
};

export function getRequestId(res: { locals: { requestId?: string } }): string {
  return res.locals.requestId ?? 'unknown';
}
