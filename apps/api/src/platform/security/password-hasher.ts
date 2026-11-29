import { createHmac } from 'node:crypto';
import argon2 from 'argon2';
import { Semaphore } from './semaphore';

export interface PasswordHasherOptions {
  readonly pepper: string;
  readonly memoryKib: number;
  readonly timeCost: number;
  readonly parallelism: number;
  readonly maxConcurrent: number;
}

/**
 * Argon2id with a secret pepper.
 *
 *  1. The password is normalised (NFKC) so visually identical Unicode strings hash the same.
 *  2. It is passed through HMAC-SHA-256 keyed with the pepper, which lives in the secret manager. A stolen database
 *     alone cannot be attacked offline; the attacker would also need the pepper.
 *  3. The result is hashed with Argon2id. The encoded hash carries its own parameters, so cost can be raised later:
 *     `needsRehash` tells the login code to upgrade the stored hash after a successful sign-in.
 *  4. Hashing runs behind a semaphore, so a burst of logins cannot exhaust memory.
 */
export class PasswordHasher {
  private dummyHash: Promise<string> | undefined;
  private readonly gate: Semaphore;

  constructor(private readonly options: PasswordHasherOptions) {
    this.gate = new Semaphore(options.maxConcurrent);
  }

  async hash(password: string): Promise<string> {
    return this.gate.run(() => argon2.hash(this.prepare(password), this.argonOptions()));
  }

  async verify(hash: string, password: string): Promise<boolean> {
    return this.gate.run(async () => {
      try {
        return await argon2.verify(hash, this.prepare(password));
      } catch {
        // A malformed stored hash must look like a wrong password, never like an error.
        return false;
      }
    });
  }

  /** True when the stored hash was made with weaker parameters than the current settings. */
  needsRehash(hash: string): boolean {
    return argon2.needsRehash(hash, {
      memoryCost: this.options.memoryKib,
      timeCost: this.options.timeCost,
      parallelism: this.options.parallelism,
    });
  }

  /**
   * Does the same work as a real verification against a throw-away hash. Used when the account does not exist, so
   * "unknown user" and "wrong password" take the same time and cannot be told apart.
   */
  async verifyAgainstDummy(password: string): Promise<false> {
    this.dummyHash ??= this.hash('stride-dummy-password-for-timing-equalisation');
    await this.verify(await this.dummyHash, password);
    return false;
  }

  private prepare(password: string): string {
    return createHmac('sha256', this.options.pepper)
      .update(password.normalize('NFKC'))
      .digest('base64');
  }

  private argonOptions() {
    return {
      type: argon2.argon2id as 2,
      memoryCost: this.options.memoryKib,
      timeCost: this.options.timeCost,
      parallelism: this.options.parallelism,
    };
  }
}
