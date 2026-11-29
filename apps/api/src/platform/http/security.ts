import cors from 'cors';
import helmet from 'helmet';
import type { RequestHandler } from 'express';
import type { Config } from '../../config/env';

/**
 * The API only ever returns JSON, so the content security policy forbids everything, and
 * responses are never cached by a browser or a shared proxy.
 */
export function securityHeaders(): RequestHandler[] {
  const noStore: RequestHandler = (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    next();
  };
  return [
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      },
      crossOriginResourcePolicy: { policy: 'same-site' },
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'no-referrer' },
      strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: true },
    }),
    noStore,
  ];
}

/**
 * CORS allows exactly the configured web origins (credentials are needed for the web refresh cookie) and nothing else.
 * The mobile app does not use CORS. With no configured origins, no CORS headers are sent at all.
 */
export function corsPolicy(config: Pick<Config, 'WEB_ORIGINS'>): RequestHandler {
  if (config.WEB_ORIGINS.length === 0)
    return (_req, _res, next) => {
      next();
    };
  const allowed = new Set(config.WEB_ORIGINS);
  return cors({
    origin: (origin, callback) => {
      callback(null, origin !== undefined && allowed.has(origin));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: [
      'Authorization',
      'Content-Type',
      'Idempotency-Key',
      'If-Match',
      'X-Request-Id',
      'X-Stride-Client',
      'X-Stride-Platform',
      'X-Stride-App-Version',
      'X-Stride-CSRF',
    ],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  });
}
