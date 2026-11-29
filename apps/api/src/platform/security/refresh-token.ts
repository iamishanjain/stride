import { randomToken, sha256Hex } from './crypto';

/** Opaque 256-bit refresh token. Only its SHA-256 is stored, so a database leak yields nothing usable. */
export function newRefreshToken(): { token: string; hash: string } {
  const token = randomToken(32);
  return { token, hash: sha256Hex(token) };
}

export const hashToken = sha256Hex;
