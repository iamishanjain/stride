import { pino, type Logger } from 'pino';

export type { Logger } from 'pino';

/**
 * Fields that must never reach a log line: credentials, tokens, cookies and anything location-like.
 * Redaction is by path, applied to every log call, including ones added later.
 */
export const REDACT_PATHS: readonly string[] = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.token',
  '*.refreshToken',
  '*.accessToken',
  '*.idToken',
  '*.authorization',
  '*.email',
  '*.latitude',
  '*.longitude',
  '*.lat',
  '*.lon',
];

export function createLogger(options: {
  level: string;
  destination?: pino.DestinationStream;
}): Logger {
  return pino(
    {
      level: options.level,
      base: { service: 'stride-api' },
      redact: { paths: [...REDACT_PATHS], censor: '[redacted]' },
      timestamp: pino.stdTimeFunctions.isoTime,
    },
    options.destination,
  );
}
