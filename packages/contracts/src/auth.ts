import { z } from 'zod';
import { ClientKind, DeviceInfo, Me } from './client';

/** At least 12 characters (no composition rules), at most 128, so absurd inputs never reach the hasher. */
export const Password = z.string().min(12).max(128);
export const Email = z.string().trim().max(320).pipe(z.email());
export const DisplayName = z.string().trim().min(1).max(80);

export const NonceResponse = z.object({ nonce: z.string(), expiresIn: z.number().int() }).strict();
export type NonceResponse = z.infer<typeof NonceResponse>;

/** Sign in with a Google or Apple ID token that was requested with a server-issued nonce. */
export const ProviderSignInRequest = z
  .object({
    idToken: z.string().min(20).max(8192),
    nonce: z.string().min(16).max(128),
    client: ClientKind.default('mobile'),
    device: DeviceInfo.optional(),
    /** Required the first time (account creation). The app asks the user, then retries. */
    ageConfirmed18: z.literal(true).optional(),
    displayName: z.string().trim().min(1).max(80).optional(),
  })
  .strict();
export type ProviderSignInRequest = z.infer<typeof ProviderSignInRequest>;

export const RegisterRequest = z
  .object({
    email: Email,
    password: Password,
    displayName: DisplayName,
    ageConfirmed18: z.literal(true),
  })
  .strict();
export type RegisterRequest = z.infer<typeof RegisterRequest>;

export const LoginRequest = z
  .object({
    email: Email,
    // Not length-limited to the policy: login must not reveal the policy, but it is still bounded.
    password: z.string().min(1).max(128),
    client: ClientKind.default('mobile'),
    device: DeviceInfo.optional(),
  })
  .strict();
export type LoginRequest = z.infer<typeof LoginRequest>;

export const TokenResponse = z
  .object({
    tokenType: z.literal('Bearer'),
    accessToken: z.string(),
    expiresIn: z.number().int(),
    /** Mobile only. Web clients get the refresh token in an HttpOnly cookie instead. */
    refreshToken: z.string().optional(),
    me: Me,
    /** Present only right after MFA enrolment: shown once, never again. */
    recoveryCodes: z.array(z.string()).optional(),
  })
  .strict();
export type TokenResponse = z.infer<typeof TokenResponse>;

export const MfaChallengeResponse = z
  .object({
    status: z.enum(['mfa_required', 'mfa_enrollment_required']),
    challengeToken: z.string(),
    expiresIn: z.number().int(),
  })
  .strict();
export type MfaChallengeResponse = z.infer<typeof MfaChallengeResponse>;

export const LoginResponse = z.union([TokenResponse, MfaChallengeResponse]);
export type LoginResponse = z.infer<typeof LoginResponse>;

export const RefreshRequest = z
  .object({ refreshToken: z.string().min(20).max(256).optional() })
  .strict();
export type RefreshRequest = z.infer<typeof RefreshRequest>;

export const AcceptedResponse = z.object({ status: z.literal('accepted') }).strict();

export const ForgotPasswordRequest = z.object({ email: Email }).strict();
export const ResetPasswordRequest = z
  .object({ token: z.string().min(20).max(128), password: Password })
  .strict();
export const VerifyEmailRequest = z.object({ token: z.string().min(20).max(128) }).strict();

const Totp = z.string().regex(/^\d{6}$/, 'must be 6 digits');
const RecoveryCode = z.string().regex(/^[A-Za-z0-9]{5}-[A-Za-z0-9]{5}$/, 'invalid recovery code');

export const MfaVerifyRequest = z
  .object({
    challengeToken: z.string().min(20).max(2048),
    code: Totp.optional(),
    recoveryCode: RecoveryCode.optional(),
    device: DeviceInfo.optional(),
  })
  .strict()
  .refine(
    (value) => (value.code === undefined) !== (value.recoveryCode === undefined),
    'send exactly one of code or recoveryCode',
  );
export type MfaVerifyRequest = z.infer<typeof MfaVerifyRequest>;

export const MfaEnrollStartRequest = z
  .object({ challengeToken: z.string().min(20).max(2048).optional() })
  .strict();
export const MfaEnrollStartResponse = z
  .object({ secret: z.string(), otpauthUri: z.string() })
  .strict();
export const MfaEnrollConfirmRequest = z
  .object({
    challengeToken: z.string().min(20).max(2048).optional(),
    code: Totp,
    device: DeviceInfo.optional(),
  })
  .strict();
export const MfaConfirmedResponse = z.object({ recoveryCodes: z.array(z.string()) }).strict();
