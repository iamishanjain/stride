import { z } from 'zod';

/** A UUID (any version). Client-generated ids are UUIDv7. */
export const Uuid = z.uuid();

/** Keyset pagination: an opaque cursor handed back by the server, never built by clients. */
export const PageQuery = z
  .object({
    cursor: z.string().min(1).max(512).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  })
  .strict();

export type PageQuery = z.infer<typeof PageQuery>;

export const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextCursor: z.string().nullable() }).strict();
