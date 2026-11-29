import { z } from 'zod';

/**
 * RFC 9457 "problem details". Every error the API returns has this shape and nothing else:
 * no stack traces, no internal messages, no database details.
 */
export const ProblemDetails = z
  .object({
    type: z.string(),
    title: z.string(),
    status: z.number().int().min(400).max(599),
    detail: z.string().optional(),
    code: z.string(),
    requestId: z.string(),
    /** Field-level validation problems, when the request body or query was invalid. */
    errors: z.array(z.object({ path: z.string(), message: z.string() }).strict()).optional(),
  })
  .strict();

export type ProblemDetails = z.infer<typeof ProblemDetails>;
