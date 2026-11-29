import { z } from 'zod';

export const LivenessResponse = z.object({ status: z.literal('ok') }).strict();
export type LivenessResponse = z.infer<typeof LivenessResponse>;

export const ReadinessResponse = z
  .object({
    status: z.enum(['ready', 'unavailable']),
    checks: z.object({ database: z.enum(['up', 'down']) }).strict(),
  })
  .strict();
export type ReadinessResponse = z.infer<typeof ReadinessResponse>;
