import { describe, expect, it } from 'vitest';
import { AttemptLimiter } from './attempt-limiter';
import type { Clock } from '../time/clock';

class TestClock implements Clock {
  constructor(public t = 1_000_000) {}
  now(): Date {
    return new Date(this.t);
  }
}

describe('AttemptLimiter', () => {
  it('locks after the limit and unlocks after the lock period', () => {
    const clock = new TestClock();
    const limiter = new AttemptLimiter(clock, 3, 60_000, 120_000);
    for (let i = 0; i < 2; i += 1) limiter.recordFailure('a');
    expect(limiter.isLocked('a')).toBe(false);
    limiter.recordFailure('a');
    expect(limiter.isLocked('a')).toBe(true);
    clock.t += 119_000;
    expect(limiter.isLocked('a')).toBe(true);
    clock.t += 2_000;
    expect(limiter.isLocked('a')).toBe(false);
  });

  it('counts per key, resets on success, and forgets failures outside the window', () => {
    const clock = new TestClock();
    const limiter = new AttemptLimiter(clock, 3, 60_000, 120_000);
    limiter.recordFailure('a');
    limiter.recordFailure('a');
    limiter.recordFailure('b');
    limiter.reset('a');
    limiter.recordFailure('a');
    expect(limiter.isLocked('a')).toBe(false);
    clock.t += 61_000;
    limiter.recordFailure('b');
    limiter.recordFailure('b');
    expect(limiter.isLocked('b')).toBe(false); // the old failure aged out of the window
  });
});
