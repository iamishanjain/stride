import { createHash } from 'node:crypto';
import type { ClientKind, Platform, Role } from '@stride/contracts';
import type { FlagDefinition } from './flag.registry';

/** The rules stored for one flag. Empty lists mean "no restriction". */
export interface StoredRules {
  readonly enabled: boolean;
  readonly rolloutPercent: number;
  readonly allowClients: readonly string[];
  readonly allowPlatforms: readonly string[];
  readonly allowRoles: readonly string[];
  readonly minAppVersion: string | null;
  readonly allowUserIds: readonly string[];
  readonly denyUserIds: readonly string[];
}

export interface FlagContext {
  readonly userId?: string | undefined;
  readonly role?: Role | undefined;
  readonly client?: ClientKind | undefined;
  readonly platform?: Platform | undefined;
  readonly appVersion?: string | undefined;
}

/** Stable 0..99 bucket per flag and user: the same user always lands in the same place, and flags are independent. */
export function rolloutBucket(flag: string, userId: string): number {
  const digest = createHash('sha256').update(`${flag}:${userId}`).digest();
  return digest.readUInt32BE(0) % 100;
}

/** Compares dotted numeric versions ("1.10" > "1.9"). Returns <0, 0 or >0. */
export function compareVersions(a: string, b: string): number {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Pure decision: no I/O, no clock. Order (first match wins):
 * 1. deny-list -> off          2. master switch off -> off
 * 3. client / platform / role / minimum version must match when restricted
 * 4. allow-list -> on          5. percentage rollout (anonymous callers only qualify at 100%)
 * Without a stored row the code default applies, with no restrictions.
 */
export function evaluateFlag(
  definition: FlagDefinition,
  flag: string,
  rules: StoredRules | null,
  ctx: FlagContext,
): boolean {
  if (!rules) return definition.defaultEnabled;
  if (ctx.userId && rules.denyUserIds.includes(ctx.userId)) return false;
  if (!rules.enabled) return false;
  if (rules.allowClients.length > 0 && !(ctx.client && rules.allowClients.includes(ctx.client)))
    return false;
  if (
    rules.allowPlatforms.length > 0 &&
    !(ctx.platform && rules.allowPlatforms.includes(ctx.platform))
  )
    return false;
  if (rules.allowRoles.length > 0 && !(ctx.role && rules.allowRoles.includes(ctx.role)))
    return false;
  if (
    rules.minAppVersion !== null &&
    !(ctx.appVersion && compareVersions(ctx.appVersion, rules.minAppVersion) >= 0)
  )
    return false;
  if (ctx.userId && rules.allowUserIds.includes(ctx.userId)) return true;
  if (rules.rolloutPercent >= 100) return true;
  if (rules.rolloutPercent <= 0 || !ctx.userId) return false;
  return rolloutBucket(flag, ctx.userId) < rules.rolloutPercent;
}
