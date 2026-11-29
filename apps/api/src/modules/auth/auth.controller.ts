import type { Request, Response } from 'express';
import type {
  LoginRequest,
  MfaVerifyRequest,
  ProviderSignInRequest,
  RefreshRequest,
  RegisterRequest,
  TokenResponse,
  MfaChallengeResponse,
} from '@stride/contracts';
import { UnauthorizedError } from '../../platform/errors/app-error';
import { getPrincipal } from '../../platform/http/principal';
import type { AccountService } from './account.service';
import type { MfaService } from './mfa.service';
import type { PasswordAuthService } from './password-auth.service';
import type { ProviderAuthService, ProviderName } from './provider-auth.service';
import type { RefreshCookie } from './refresh-cookie';
import type { RequestContext, SignInResult } from './auth.types';
import type { SessionService } from './session.service';

export interface AuthControllerDeps {
  readonly password: PasswordAuthService;
  readonly provider: ProviderAuthService;
  readonly mfa: MfaService;
  readonly sessions: SessionService;
  readonly account: AccountService;
  readonly cookie: RefreshCookie;
}

/** HTTP only: reads the request, calls one service method, shapes the response. No business rules live here. */
export class AuthController {
  constructor(private readonly d: AuthControllerDeps) {}

  nonce = async (_req: Request, res: Response): Promise<void> => {
    res.json(await this.d.provider.issueNonce());
  };

  provider =
    (name: ProviderName) =>
    async (req: Request, res: Response): Promise<void> => {
      const body = req.body as ProviderSignInRequest;
      this.respond(
        res,
        await this.d.provider.signIn(name, body, this.context(req, body.client, body.device)),
      );
    };

  register = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as RegisterRequest;
    await this.d.password.register(body, this.context(req, 'mobile'));
    res.status(202).json({ status: 'accepted' });
  };

  login = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as LoginRequest;
    this.respond(
      res,
      await this.d.password.login(body, this.context(req, body.client, body.device)),
    );
  };

  refresh = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as RefreshRequest;
    const cookieToken = this.d.cookie.read(req);
    const token = cookieToken ?? body.refreshToken;
    if (!token) throw new UnauthorizedError('Sign in to continue.');
    const issued = await this.d.sessions.refresh(
      token,
      cookieToken ? 'cookie' : 'body',
      this.context(req, 'mobile'),
    );
    const me = await this.d.account.me(issued.userId);
    this.respond(res, { kind: 'tokens', tokens: issued, me });
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as RefreshRequest;
    const token = this.d.cookie.read(req) ?? body.refreshToken;
    if (token) await this.d.sessions.logoutWithRefreshToken(token, this.context(req, 'mobile'));
    this.d.cookie.clear(res);
    res.status(204).end();
  };

  logoutAll = async (req: Request, res: Response): Promise<void> => {
    const principal = getPrincipal(res);
    if (!principal) throw new UnauthorizedError();
    await this.d.sessions.logoutAll(principal.userId, this.context(req, principal.client));
    this.d.cookie.clear(res);
    res.status(204).end();
  };

  forgotPassword = async (req: Request, res: Response): Promise<void> => {
    await this.d.password.forgotPassword(
      (req.body as { email: string }).email,
      this.context(req, 'mobile'),
    );
    res.status(202).json({ status: 'accepted' });
  };

  resetPassword = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as { token: string; password: string };
    await this.d.password.resetPassword(body.token, body.password, this.context(req, 'mobile'));
    res.status(204).end();
  };

  verifyEmail = async (req: Request, res: Response): Promise<void> => {
    await this.d.password.verifyEmail(
      (req.body as { token: string }).token,
      this.context(req, 'mobile'),
    );
    res.status(204).end();
  };

  mfaVerify = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as MfaVerifyRequest;
    this.respond(res, await this.d.mfa.verify(body, this.context(req, 'mobile', body.device)));
  };

  enrollStartFromChallenge = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as { challengeToken?: string };
    if (!body.challengeToken) throw new UnauthorizedError('Sign in again.');
    res.json(await this.d.mfa.startFromChallenge(body.challengeToken));
  };

  enrollConfirmFromChallenge = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as {
      challengeToken?: string;
      code: string;
      device?: RequestContext['device'];
    };
    if (!body.challengeToken) throw new UnauthorizedError('Sign in again.');
    this.respond(
      res,
      await this.d.mfa.confirmFromChallenge(
        body.challengeToken,
        body.code,
        this.context(req, 'mobile', body.device),
      ),
    );
  };

  me = async (_req: Request, res: Response): Promise<void> => {
    const principal = getPrincipal(res);
    if (!principal) throw new UnauthorizedError();
    res.json(await this.d.account.me(principal.userId));
  };

  enrollStart = async (_req: Request, res: Response): Promise<void> => {
    const principal = getPrincipal(res);
    if (!principal) throw new UnauthorizedError();
    res.json(await this.d.mfa.startEnrollment(principal.userId));
  };

  enrollConfirm = async (req: Request, res: Response): Promise<void> => {
    const principal = getPrincipal(res);
    if (!principal) throw new UnauthorizedError();
    const recoveryCodes = await this.d.mfa.confirmEnrollment(
      principal.userId,
      (req.body as { code: string }).code,
      this.context(req, principal.client),
    );
    res.json({ recoveryCodes });
  };

  /** Web clients get the refresh token as an HttpOnly cookie and never in the body; mobile gets it in the body. */
  private respond(res: Response, result: SignInResult): void {
    if (result.kind === 'challenge') {
      const body: MfaChallengeResponse = {
        status: result.status,
        challengeToken: result.challengeToken,
        expiresIn: result.expiresIn,
      };
      res.json(body);
      return;
    }
    const { tokens } = result;
    const body: TokenResponse = {
      tokenType: 'Bearer',
      accessToken: tokens.accessToken,
      expiresIn: tokens.expiresIn,
      me: result.me,
      ...(tokens.client === 'mobile' ? { refreshToken: tokens.refreshToken } : {}),
      ...(result.recoveryCodes ? { recoveryCodes: result.recoveryCodes } : {}),
    };
    if (tokens.client !== 'mobile') this.d.cookie.set(res, tokens.refreshToken);
    res.json(body);
  }

  private context(
    req: Request,
    client: RequestContext['client'],
    device?: RequestContext['device'],
  ): RequestContext {
    return {
      client,
      ip: req.ip,
      userAgent: req.get('user-agent'),
      device,
    };
  }
}
