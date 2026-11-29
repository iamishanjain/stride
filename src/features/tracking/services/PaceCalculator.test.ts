import {
  averagePaceMinutesPerKilometer,
  averageSpeedKmh,
  formatDuration,
  formatPace,
  formatPaceSeconds,
  paceSecondsPerKm,
} from './PaceCalculator';

describe('PaceCalculator', () => {
  it('calculates average pace', () => {
    expect(averagePaceMinutesPerKilometer(5000, 1500)).toBe(5);
    expect(formatPace(5.5)).toBe('5:30');
  });

  it('formats duration and handles empty runs', () => {
    expect(formatDuration(3661)).toBe('1:01:01');
    expect(formatDuration(59.6)).toBe('1:00');
    expect(formatDuration(5)).toBe('0:05');
    expect(formatDuration(-3)).toBe('0:00');
    expect(formatDuration(Number.NaN)).toBe('0:00');
    expect(averagePaceMinutesPerKilometer(0, 100)).toBeNull();
    expect(formatPace(null)).toBe('--:--');
  });

  it('carries seconds into minutes when rounding (no "4:60")', () => {
    expect(formatPaceSeconds(299.6)).toBe('5:00');
    expect(formatPaceSeconds(299.4)).toBe('4:59');
    expect(formatPace(4.9999)).toBe('5:00');
    expect(formatPace(5.999)).toBe('6:00');
  });

  it('never renders NaN, Infinity, zero, negative or meaningless paces', () => {
    for (const bad of [Number.NaN, Infinity, -Infinity, 0, -5, null, undefined, 3601, 100_000]) {
      expect(formatPaceSeconds(bad as number | null | undefined)).toBe('--:--');
    }
    expect(paceSecondsPerKm(0, 600)).toBeNull();
    expect(paceSecondsPerKm(5, 600)).toBeNull(); // 5 m in 10 min is noise, not a 33 min/km pace
    expect(paceSecondsPerKm(1000, 0)).toBeNull();
    expect(paceSecondsPerKm(1000, 300)).toBe(300);
    expect(formatPaceSeconds(3599)).toBe('59:59');
  });

  it('computes speed and guards empty input', () => {
    expect(averageSpeedKmh(10_000, 3600)).toBeCloseTo(10, 6);
    expect(averageSpeedKmh(0, 100)).toBe(0);
    expect(averageSpeedKmh(100, 0)).toBe(0);
    expect(averageSpeedKmh(Number.NaN, 10)).toBe(0);
  });
});
