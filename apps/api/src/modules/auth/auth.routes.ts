import { Router, type RequestHandler } from 'express';
import {
  ForgotPasswordRequest,
  LoginRequest,
  MfaEnrollConfirmRequest,
  MfaEnrollStartRequest,
  MfaVerifyRequest,
  ProviderSignInRequest,
  RefreshRequest,
  RegisterRequest,
  ResetPasswordRequest,
  VerifyEmailRequest,
} from '@stride/contracts';
import { validateBody } from '../../platform/http/validate';
import type { FlagReader } from '../flags/flag.service';
import { requireFlag } from '../flags/require-flag';
import type { AuthController } from './auth.controller';

export interface AuthRouteDeps {
  readonly controller: AuthController;
  readonly flags: FlagReader;
  readonly authenticate: RequestHandler;
  readonly csrf: RequestHandler;
  /** Looser limit for cheap, non-credential endpoints. */
  readonly generalLimit: RequestHandler;
  /** Tight limit for anything that guesses or sends mail. */
  readonly credentialLimit: RequestHandler;
}

export function authRoutes(d: AuthRouteDeps): Router {
  const router = Router();
  const c = d.controller;
  // Order matters: limit first (cheap rejection), then the feature flag, then body validation, then the handler.
  router.post('/auth/nonce', d.generalLimit, c.nonce);
  router.post(
    '/auth/google',
    d.generalLimit,
    requireFlag(d.flags, 'auth.google'),
    validateBody(ProviderSignInRequest),
    c.provider('google'),
  );
  router.post(
    '/auth/apple',
    d.generalLimit,
    requireFlag(d.flags, 'auth.apple'),
    validateBody(ProviderSignInRequest),
    c.provider('apple'),
  );

  router.post(
    '/auth/register',
    d.credentialLimit,
    requireFlag(d.flags, 'auth.password'),
    requireFlag(d.flags, 'auth.registration'),
    validateBody(RegisterRequest),
    c.register,
  );
  // The login flag depends on the client (admin has its own switch), so the service decides.
  router.post('/auth/login', d.credentialLimit, validateBody(LoginRequest), c.login);
  router.post(
    '/auth/password/forgot',
    d.credentialLimit,
    requireFlag(d.flags, 'auth.password'),
    validateBody(ForgotPasswordRequest),
    c.forgotPassword,
  );
  router.post(
    '/auth/password/reset',
    d.credentialLimit,
    requireFlag(d.flags, 'auth.password'),
    validateBody(ResetPasswordRequest),
    c.resetPassword,
  );
  router.post(
    '/auth/email/verify',
    d.credentialLimit,
    requireFlag(d.flags, 'auth.password'),
    validateBody(VerifyEmailRequest),
    c.verifyEmail,
  );

  // Sessions and the second factor must keep working whatever flags say: turning a flag off never strands or weakens a signed-in user.
  router.post('/auth/refresh', d.generalLimit, d.csrf, validateBody(RefreshRequest), c.refresh);
  router.post('/auth/logout', d.generalLimit, d.csrf, validateBody(RefreshRequest), c.logout);
  router.post('/auth/logout-all', d.generalLimit, d.authenticate, c.logoutAll);
  router.post('/auth/mfa/verify', d.credentialLimit, validateBody(MfaVerifyRequest), c.mfaVerify);
  router.post(
    '/auth/mfa/enroll/start',
    d.credentialLimit,
    validateBody(MfaEnrollStartRequest),
    c.enrollStartFromChallenge,
  );
  router.post(
    '/auth/mfa/enroll/confirm',
    d.credentialLimit,
    validateBody(MfaEnrollConfirmRequest),
    c.enrollConfirmFromChallenge,
  );

  router.get('/me', d.generalLimit, d.authenticate, c.me);
  router.post(
    '/me/mfa/enroll/start',
    d.credentialLimit,
    d.authenticate,
    requireFlag(d.flags, 'auth.mfa'),
    c.enrollStart,
  );
  router.post(
    '/me/mfa/enroll/confirm',
    d.credentialLimit,
    d.authenticate,
    requireFlag(d.flags, 'auth.mfa'),
    validateBody(MfaEnrollConfirmRequest),
    c.enrollConfirm,
  );
  return router;
}
