import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { ValidationError } from '../errors/app-error';

/**
 * Parses the JSON body with a strict Zod schema and replaces `req.body` with the parsed value, so handlers only
 * ever see data that passed validation. Error messages carry field paths, never the submitted values.
 */
export const validateBody =
  <T>(schema: ZodType<T>): RequestHandler =>
  (req, _res, next) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      throw new ValidationError(
        'The request body is invalid.',
        result.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      );
    }
    req.body = result.data;
    next();
  };
