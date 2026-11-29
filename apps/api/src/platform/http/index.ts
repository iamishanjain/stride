import express, { type RequestHandler } from 'express';
import type { Config } from '../../config/env';
import { requireJsonBody, requestTimeout } from './request-guards';

/** Timeout, content-type check and the size-limited, strict JSON parser. */
export function requestGuards(
  config: Pick<Config, 'REQUEST_TIMEOUT_MS' | 'BODY_LIMIT_BYTES'>,
): RequestHandler[] {
  return [
    requestTimeout(config.REQUEST_TIMEOUT_MS),
    requireJsonBody,
    // strict: only objects and arrays; no other parsers are installed, so forms and multipart are never parsed here.
    express.json({ limit: config.BODY_LIMIT_BYTES, strict: true, type: 'application/json' }),
  ];
}
