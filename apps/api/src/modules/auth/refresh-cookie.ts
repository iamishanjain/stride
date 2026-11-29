import type { Request, Response } from 'express';
import { parse, serialize } from 'cookie';

export interface RefreshCookie {
  readonly name: string;
  set(res: Response, token: string): void;
  clear(res: Response): void;
  read(req: Request): string | undefined;
}

/**
 * The web refresh token lives in an HttpOnly cookie, so page scripts (and therefore XSS) can never read it.
 * In production the `__Host-` prefix makes the browser insist on Secure, Path=/ and no Domain, so a sibling subdomain
 * cannot overwrite it. SameSite=Strict keeps it off cross-site requests.
 */
export function createRefreshCookie(options: {
  production: boolean;
  maxAgeSeconds: number;
}): RefreshCookie {
  const name = options.production ? '__Host-stride_rt' : 'stride_rt';
  const base = {
    httpOnly: true,
    secure: options.production,
    sameSite: 'strict' as const,
    path: '/',
  };
  return {
    name,
    set: (res, token) => {
      res.append('Set-Cookie', serialize(name, token, { ...base, maxAge: options.maxAgeSeconds }));
    },
    clear: (res) => {
      res.append('Set-Cookie', serialize(name, '', { ...base, maxAge: 0 }));
    },
    read: (req) => {
      const header = req.headers.cookie;
      return header ? parse(header)[name] : undefined;
    },
  };
}
