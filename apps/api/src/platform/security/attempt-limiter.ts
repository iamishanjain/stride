import type { Clock } from '../time/clock';

/**
 * Counts failed second-factor guesses per account and locks further attempts for a while.
 * In memory, so it protects one instance; the per-IP rate limit and the 6-digit code's 30 s lifetime cover the rest
 * (see docs/security/accepted-risks.md; it moves to a shared store with the first multi-instance deployment).
 */
export class AttemptLimiter {
  private readonly entries = new Map<
    string,
    { failures: number; lockedUntil: number; firstAt: number }
  >();

  constructor(
    private readonly clock: Clock,
    private readonly maxFailures = 5,
    private readonly windowMs = 10 * 60_000,
    private readonly lockMs = 10 * 60_000,
  ) {}

  isLocked(key: string): boolean {
    const entry = this.entries.get(key);
    return entry !== undefined && entry.lockedUntil > this.clock.now().getTime();
  }

  recordFailure(key: string): void {
    const now = this.clock.now().getTime();
    const current = this.entries.get(key);
    const fresh = !current || now - current.firstAt > this.windowMs;
    const entry = fresh ? { failures: 0, lockedUntil: 0, firstAt: now } : current;
    entry.failures += 1;
    if (entry.failures >= this.maxFailures) entry.lockedUntil = now + this.lockMs;
    this.entries.set(key, entry);
    if (this.entries.size > 10_000) this.prune(now);
  }

  reset(key: string): void {
    this.entries.delete(key);
  }

  private prune(now: number): void {
    for (const [key, entry] of this.entries)
      if (entry.lockedUntil < now && now - entry.firstAt > this.windowMs) this.entries.delete(key);
  }
}
