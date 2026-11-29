import type { Request, Response } from 'express';
import type { ClientKind, Platform, Role } from '@stride/contracts';

/** The verified caller. Built by the `authenticate` middleware from the token plus a fresh database read. */
export interface Principal {
  readonly userId: string;
  readonly sessionId: string;
  readonly role: Role;
  readonly client: ClientKind;
  readonly amr: readonly string[];
}

declare module 'express-serve-static-core' {
  interface Locals {
    principal?: Principal;
  }
}

export const getPrincipal = (res: Response): Principal | undefined => res.locals.principal;

/** Facts about the calling app, sent by our own clients in headers. Advisory only: never used for access control. */
export interface ClientHints {
  readonly client?: ClientKind;
  readonly platform?: Platform;
  readonly appVersion?: string;
}

const CLIENTS = new Set<string>(['mobile', 'dashboard', 'admin']);
const PLATFORMS = new Set<string>(['ios', 'android', 'web']);
const VERSION = /^\d{1,5}(?:\.\d{1,5}){0,2}$/;

export function readClientHints(req: Request): ClientHints {
  const client = req.get('x-stride-client');
  const platform = req.get('x-stride-platform');
  const version = req.get('x-stride-app-version');
  return {
    ...(client && CLIENTS.has(client) ? { client: client as ClientKind } : {}),
    ...(platform && PLATFORMS.has(platform) ? { platform: platform as Platform } : {}),
    ...(version && VERSION.test(version) ? { appVersion: version } : {}),
  };
}
