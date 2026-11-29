import type { ClientKind, DeviceInfo, Me } from '@stride/contracts';
import type { AuditContext } from '../audit/audit.service';

export type { AuditContext };

export interface RequestContext extends AuditContext {
  readonly client: ClientKind;
  readonly device?: DeviceInfo | undefined;
}

export interface IssuedTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresIn: number;
  readonly sessionId: string;
  readonly userId: string;
  readonly client: ClientKind;
}

export type SignInResult =
  | {
      readonly kind: 'tokens';
      readonly tokens: IssuedTokens;
      readonly me: Me;
      readonly recoveryCodes?: string[];
    }
  | {
      readonly kind: 'challenge';
      readonly status: 'mfa_required' | 'mfa_enrollment_required';
      readonly challengeToken: string;
      readonly expiresIn: number;
    };

export const PRIVILEGED_ROLES = ['moderator', 'admin', 'superadmin'] as const;
export const isPrivileged = (role: string): boolean =>
  (PRIVILEGED_ROLES as readonly string[]).includes(role);
