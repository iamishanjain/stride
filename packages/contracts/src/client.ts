import { z } from 'zod';
import { Uuid } from './common';

/** Which of our applications is calling. Sent as `X-Stride-Client` and in sign-in bodies. */
export const ClientKind = z.enum(['mobile', 'dashboard', 'admin']);
export type ClientKind = z.infer<typeof ClientKind>;

export const Platform = z.enum(['ios', 'android', 'web']);
export type Platform = z.infer<typeof Platform>;

export const Role = z.enum(['user', 'moderator', 'admin', 'superadmin']);
export type Role = z.infer<typeof Role>;

/** Optional device description, stored so users can see and revoke their sessions. */
export const DeviceInfo = z
  .object({
    id: Uuid,
    platform: Platform,
    appVersion: z.string().max(32).optional(),
    osVersion: z.string().max(32).optional(),
  })
  .strict();
export type DeviceInfo = z.infer<typeof DeviceInfo>;

/** What a user may see of any account: never roles, emails or status. */
export const PublicUser = z
  .object({ id: Uuid, displayName: z.string(), username: z.string().nullable() })
  .strict();
export type PublicUser = z.infer<typeof PublicUser>;

/** The caller's own account. */
export const Me = z
  .object({
    id: Uuid,
    displayName: z.string(),
    username: z.string().nullable(),
    role: Role,
    email: z.string().nullable(),
    emailVerified: z.boolean(),
    mfaEnabled: z.boolean(),
  })
  .strict();
export type Me = z.infer<typeof Me>;
