import { randomInt } from 'node:crypto';

// No 0/O or 1/I/L: recovery codes get typed by people from paper.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const group = (): string =>
  Array.from({ length: 5 }, () => ALPHABET.charAt(randomInt(ALPHABET.length))).join('');

export const newRecoveryCode = (): string => `${group()}-${group()}`;
export const newRecoveryCodes = (count = 10): string[] =>
  Array.from({ length: count }, newRecoveryCode);
export const normalizeRecoveryCode = (code: string): string => code.trim().toUpperCase();
