import type { RequestHandler } from 'express';
import { ForbiddenError } from '../errors/app-error';

export const CSRF_HEADER = 'x-stride-csrf';

/**
 * Cross-site request forgery defence for the one place a browser sends credentials on its own: the refresh cookie.
 * A request that carries the cookie must also (1) send our custom header, which a plain cross-site form or image cannot
 * (and a cross-origin fetch needs a CORS preflight that only the allow-listed origins pass), and (2) if the browser
 * names an Origin, it must be one of ours. The cookie is also SameSite=Strict. Bearer-token requests carry no ambient
 * credentials, so they need none of this.
 */
export function csrfGuard(cookieName: string, allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (req, _res, next) => {
    const hasCookie = (req.headers.cookie ?? '')
      .split(';')
      .some((part) => part.trim().startsWith(`${cookieName}=`));
    if (!hasCookie) {
      next();
      return;
    }
    const origin = req.get('origin');
    if (req.get(CSRF_HEADER) !== '1' || (origin !== undefined && !allowed.has(origin))) {
      throw new ForbiddenError('Request blocked.');
    }
    next();
  };
}
