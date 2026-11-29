import { z } from 'zod';
import { ClientKind, Platform, Role } from './client';

/** Flag keys are lower-case dotted names: `area.feature`. */
export const FlagKey = z
  .string()
  .regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/)
  .max(64);

/** What a client may know: only the flags the registry marks as visible, already evaluated for that caller. */
export const FlagsResponse = z
  .object({ flags: z.record(z.string(), z.boolean()), evaluatedAt: z.string() })
  .strict();
export type FlagsResponse = z.infer<typeof FlagsResponse>;

export const FlagRules = z
  .object({
    enabled: z.boolean(),
    rolloutPercent: z.number().int().min(0).max(100),
    allowClients: z.array(ClientKind).max(3),
    allowPlatforms: z.array(Platform).max(3),
    allowRoles: z.array(Role).max(4),
    minAppVersion: z
      .string()
      .regex(/^\d+(\.\d+){0,2}$/)
      .nullable(),
    allowUserIds: z.array(z.uuid()).max(500),
    denyUserIds: z.array(z.uuid()).max(500),
    note: z.string().max(500).nullable(),
  })
  .strict();
export type FlagRules = z.infer<typeof FlagRules>;

/** Admin view: the registry facts plus the current rules and the effective default. */
export const AdminFlag = z
  .object({
    key: FlagKey,
    description: z.string(),
    kind: z.enum(['release', 'ops', 'permission']),
    owner: z.string(),
    exposeToClients: z.boolean(),
    defaultEnabled: z.boolean(),
    rules: FlagRules.nullable(),
    updatedAt: z.string().nullable(),
  })
  .strict();
export type AdminFlag = z.infer<typeof AdminFlag>;

export const UpdateFlagRequest = FlagRules.extend({
  reason: z.string().trim().min(3).max(500),
}).strict();
export type UpdateFlagRequest = z.infer<typeof UpdateFlagRequest>;
