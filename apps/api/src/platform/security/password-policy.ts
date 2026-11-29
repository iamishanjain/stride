import { ZxcvbnFactory } from '@zxcvbn-ts/core';
import * as common from '@zxcvbn-ts/language-common';
import * as english from '@zxcvbn-ts/language-en';

const estimator = new ZxcvbnFactory({
  translations: english.translations,
  graphs: common.adjacencyGraphs,
  dictionary: { ...common.dictionary, ...english.dictionary },
});

export type PasswordCheck = { ok: true } | { ok: false; message: string };

const MIN_SCORE = 3;

/**
 * Strength by estimated guessability, not by composition rules ("one capital, one symbol" produces `Password1!`).
 * Runs locally: no password or hash prefix is ever sent to another service. Length limits live in the contract schema.
 */
export function checkPasswordStrength(
  password: string,
  personal: { email?: string; displayName?: string },
): PasswordCheck {
  const emailLocal = personal.email?.split('@')[0];
  const userInputs = [
    emailLocal,
    personal.displayName,
    ...(personal.displayName?.split(/\s+/) ?? []),
  ].filter((value): value is string => typeof value === 'string' && value.length > 2);
  const lowered = password.toLowerCase();
  if (personal.email?.toLowerCase() === lowered)
    return { ok: false, message: 'Password must not be your email address.' };
  // Reject anything that embeds the user's own identifiers, however it is padded: "ishanjain2024ishan".
  const squash = (value: string): string => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const squashed = squash(password);
  const identifiers = [emailLocal, personal.displayName]
    .map((v) => (v ? squash(v) : ''))
    .filter((v) => v.length >= 4);
  if (identifiers.some((id) => squashed.includes(id))) {
    return { ok: false, message: 'Password must not contain your name or email address.' };
  }
  const result = estimator.check(password, userInputs);
  if (result.score < MIN_SCORE)
    return {
      ok: false,
      message: 'That password is too easy to guess. Use a longer, less predictable one.',
    };
  return { ok: true };
}
