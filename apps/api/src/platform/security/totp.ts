import { generateSecret, generateURI, verify } from 'otplib';

const PERIOD_SECONDS = 30;

export const newTotpSecret = (): string => generateSecret();

export function totpUri(secret: string, accountLabel: string, issuer = 'Stride'): string {
  return generateURI({ issuer, label: accountLabel, secret });
}

export type TotpResult = { valid: true; step: number } | { valid: false };

/**
 * Accepts the current 30-second code and one step either side (clock drift). `lastUsedStep` makes every code
 * single-use: a code from the same or an earlier step than the last accepted one is rejected, so an observed
 * code cannot be replayed within its validity window.
 */
export async function verifyTotp(
  secret: string,
  code: string,
  nowMs: number,
  lastUsedStep: number | null,
): Promise<TotpResult> {
  const result = await verify({
    secret,
    token: code,
    epoch: Math.floor(nowMs / 1000),
    epochTolerance: PERIOD_SECONDS,
  });
  if (!result.valid) return { valid: false };
  const step = Math.floor(nowMs / 1000 / PERIOD_SECONDS) + result.delta;
  if (lastUsedStep !== null && step <= lastUsedStep) return { valid: false };
  return { valid: true, step };
}
