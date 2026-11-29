import {
  calculateMaxSpeedMps,
  calculatePaceSamples,
  calculateSplits,
  getElevationStats,
  smoothAltitudes,
  summarizeActivity,
  verifyActivityIntegrity,
} from './ActivityAnalytics';
import { computeRouteDistance, haversineDistanceMeters } from './DistanceCalculator';
import { replayTrack } from './GPSProcessor';
import { Activity, GPSPoint } from '../types/tracking.types';
import { T0, offset, pauseResume, seeded, straightLine } from '../__fixtures__/tracks';

const activityFrom = (points: GPSPoint[], overrides: Partial<Activity> = {}): Activity => {
  const distanceMeters = computeRouteDistance(points);
  const elapsedSeconds = points.length ? (points[points.length - 1].timestamp - points[0].timestamp) / 1000 : 0;
  return {
    id: 'a', startedAt: points[0]?.timestamp ?? T0, endedAt: points.at(-1)?.timestamp, distanceMeters, elapsedSeconds,
    status: 'finished', points: points.map((p) => ({ segmentNumber: 1, ...p })), ...overrides,
  };
};

describe('splits', () => {
  it('returns no splits without enough points', () => {
    expect(calculateSplits({ points: [] })).toEqual([]);
    expect(calculateSplits({ points: straightLine(0, 3) })).toEqual([]);
  });

  it('cuts exactly 1000 m splits at interpolated boundaries and sums to the route distance', () => {
    // 3 m/s with 2 s samples: 1000 m falls in the middle of a 6 m step.
    const activity = activityFrom(straightLine(2500, 3));
    const splits = calculateSplits(activity);
    expect(splits.map((s) => s.label)).toEqual(['1', '2', '0.50']);
    expect(splits[0].distanceMeters).toBeCloseTo(1000, 6);
    expect(splits[1].distanceMeters).toBeCloseTo(1000, 6);
    expect(splits.reduce((t, s) => t + s.distanceMeters, 0)).toBeCloseTo(activity.distanceMeters, 6);
    expect(splits[0].paceSecondsPerKm).toBeCloseTo(1000 / 3, 1);
    expect(splits[2].isPartial).toBe(true);
  });

  it('split times add up to the track time and are not inflated by the overshoot', () => {
    const activity = activityFrom(straightLine(2500, 3));
    const splits = calculateSplits(activity);
    expect(splits.reduce((t, s) => t + s.elapsedSeconds, 0)).toBeCloseTo(computeTrackSecondsOf(activity), 6);
    expect(splits[0].elapsedSeconds).toBeCloseTo(1000 / 3, 6);
  });

  it('excludes the pause gap and the distance moved while paused', () => {
    const scenario = pauseResume();
    const { points } = replayTrack(scenario.fixes, { segmentBreaksBefore: [scenario.resumeIndex] });
    const splits = calculateSplits({ points });
    const total = splits.reduce((t, s) => t + s.distanceMeters, 0);
    expect(total).toBeCloseTo(computeRouteDistance(points), 6);
    expect(total).toBeLessThan(1010);
    // 10 minute pause must not appear in any split's time: ~1000 m at 3 m/s is ~333 s
    expect(splits.reduce((t, s) => t + s.elapsedSeconds, 0)).toBeLessThan(345);
  });

  it('labels a trailing partial split with its real length and drops dust', () => {
    expect(calculateSplits(activityFrom(straightLine(1006, 3))).map((s) => s.label)).toEqual(['1']);
    expect(calculateSplits(activityFrom(straightLine(1420, 3))).map((s) => s.label)).toEqual(['1', '0.42']);
  });
});

function computeTrackSecondsOf(activity: Activity): number {
  let total = 0;
  for (let i = 1; i < activity.points.length; i += 1) total += (activity.points[i].timestamp - activity.points[i - 1].timestamp) / 1000;
  return total;
}

describe('elevation', () => {
  const flatNoisy = (seed: number, amplitude: number): GPSPoint[] => {
    const random = seeded(seed);
    return straightLine(1000, 3, { altitude: () => 120 + (random() - 0.5) * 2 * amplitude });
  };

  it('does not turn altitude noise into climbing', () => {
    const stats = getElevationStats(flatNoisy(3, 3));
    expect(stats.gain).toBeLessThan(6);
    expect(stats.loss).toBeLessThan(6);
  });

  it('measures a steady 50 m climb within the dead-band tolerance', () => {
    const points = straightLine(1000, 3, { altitude: (i) => 100 + i * 0.3 });
    const climbed = (points.length - 1) * 0.3;
    const stats = getElevationStats(points);
    expect(Math.abs(stats.gain - climbed)).toBeLessThanOrEqual(2.5);
    expect(stats.loss).toBe(0);
  });

  it('counts descents as loss, not gain', () => {
    const points = straightLine(1000, 3, { altitude: (i) => 200 - i * 0.3 });
    const stats = getElevationStats(points);
    expect(stats.gain).toBe(0);
    expect(stats.loss).toBeGreaterThan(40);
  });

  it('never treats a missing altitude as 0 m (no phantom 150 m climb)', () => {
    const points: GPSPoint[] = [
      { ...offset(0, 0), timestamp: 0, altitude: null },
      { ...offset(5, 0), timestamp: 2000, altitude: null },
      { ...offset(10, 0), timestamp: 4000, altitude: 150 },
      { ...offset(15, 0), timestamp: 6000, altitude: 150 },
    ];
    expect(getElevationStats(points).gain).toBe(0);
    expect(smoothAltitudes(points).every((v) => v === 150)).toBe(true);
    expect(getElevationStats([{ ...offset(0, 0), timestamp: 0 }]).max).toBe(0);
    expect(getElevationStats([])).toEqual({ gain: 0, loss: 0, max: 0, min: 0 });
  });

  it('split elevation gain adds up to the total gain', () => {
    const points = straightLine(2500, 3, { altitude: (i) => 100 + i * 0.2 });
    const activity = activityFrom(points);
    const splitGain = calculateSplits(activity).reduce((t, s) => t + s.elevationGainMeters, 0);
    expect(splitGain).toBeCloseTo(getElevationStats(points).gain, 6);
  });
});

describe('pace samples and speed', () => {
  it('calculates pace from GPS distance and time without crossing paused segments', () => {
    const samples = calculatePaceSamples([
      { latitude: 0, longitude: 0, timestamp: 0, segmentNumber: 0 },
      { latitude: 0, longitude: 0.001, timestamp: 60_000, segmentNumber: 0 },
      { latitude: 0, longitude: 0.002, timestamp: 120_000, segmentNumber: 1 },
    ]);
    expect(samples).toHaveLength(1);
    expect(samples[0]).toBeCloseTo(539.5, 0);
  });

  it('ignores zero-distance and zero-time pairs', () => {
    expect(calculatePaceSamples([
      { latitude: 0, longitude: 0, timestamp: 0 },
      { latitude: 0, longitude: 0, timestamp: 1000 },
      { latitude: 0, longitude: 0.0001, timestamp: 1000 },
    ])).toEqual([]);
  });

  it('reports the sustained max speed and is not inflated by jitter at a standstill', () => {
    const steady = straightLine(1000, 5, { intervalSeconds: 1 });
    expect(calculateMaxSpeedMps(steady, 10)).toBeCloseTo(5, 1);
    const wobble = straightLine(0, 1).length ? Array.from({ length: 60 }, (_, i) => ({ ...offset(i % 2 ? 4 : -4, 0), timestamp: T0 + i * 1000 })) : [];
    expect(calculateMaxSpeedMps(wobble, 10)).toBeLessThan(2);
    expect(calculateMaxSpeedMps([], 10)).toBe(0);
  });

  it('does not measure speed across a pause', () => {
    const scenario = pauseResume();
    const points = scenario.fixes.map((p, i) => ({ ...p, segmentNumber: i < scenario.resumeIndex ? 1 : 2 }));
    expect(calculateMaxSpeedMps(points, 10)).toBeCloseTo(3, 1);
  });
});

describe('summarizeActivity', () => {
  it('derives stored values from points and duration', () => {
    const activity = activityFrom(straightLine(3000, 3, { altitude: (i) => 50 + i * 0.1 }));
    const summary = summarizeActivity(activity);
    expect(summary.avgPaceSecondsPerKm).toBeCloseTo(1000 / 3, 0);
    expect(summary.bestPaceSecondsPerKm).toBeCloseTo(1000 / 3, 0);
    expect(summary.avgSpeedMps).toBeCloseTo(3, 1);
    expect(summary.maxSpeedMps).toBeCloseTo(3, 1);
    expect(summary.elevationGainMeters).toBeGreaterThan(0);
    expect(summary.splits).toHaveLength(3);
  });

  it('returns nulls for an empty activity', () => {
    const summary = summarizeActivity({ points: [], distanceMeters: 0, elapsedSeconds: 0 });
    expect(summary.avgPaceSecondsPerKm).toBeNull();
    expect(summary.bestPaceSecondsPerKm).toBeNull();
    expect(summary.avgSpeedMps).toBeNull();
    expect(summary.maxSpeedMps).toBeNull();
  });
});

describe('verifyActivityIntegrity', () => {
  const clean = () => activityFrom(replayTrack(straightLine(2500, 3)).points);

  it('passes a clean recorded activity', () => {
    expect(verifyActivityIntegrity(clean())).toEqual([]);
  });

  it('flags stored distance that disagrees with the points', () => {
    const activity = clean();
    const issues = verifyActivityIntegrity({ ...activity, distanceMeters: activity.distanceMeters + 50 });
    expect(issues.map((i) => i.code)).toContain('distance-mismatch');
  });

  it('flags active time longer than wall-clock time', () => {
    const activity = clean();
    const issues = verifyActivityIntegrity({ ...activity, elapsedSeconds: activity.elapsedSeconds + 600, endedAt: activity.startedAt + activity.elapsedSeconds * 1000 });
    expect(issues.map((i) => i.code)).toContain('time-exceeds-wall-clock');
  });

  it('flags non-finite totals, bad coordinates and unordered timestamps', () => {
    const activity = clean();
    expect(verifyActivityIntegrity({ ...activity, distanceMeters: Number.NaN })[0].code).toBe('invalid-total');
    const broken = [...activity.points];
    broken[3] = { ...broken[3], timestamp: broken[2].timestamp };
    expect(verifyActivityIntegrity({ ...activity, points: broken }).map((i) => i.code)).toContain('timestamp-order');
    const badCoord = [...activity.points];
    badCoord[1] = { ...badCoord[1], latitude: 95 };
    expect(verifyActivityIntegrity({ ...activity, points: badCoord }).map((i) => i.code)).toContain('invalid-coordinate');
  });

  it('flags stored splits that differ from recomputed ones', () => {
    const activity = clean();
    const splits = calculateSplits(activity).map((s) => ({ splitNumber: s.index, distanceMeters: s.distanceMeters, elapsedSeconds: s.elapsedSeconds }));
    expect(verifyActivityIntegrity(activity, { storedSplits: splits })).toEqual([]);
    const tampered = splits.map((s, i) => (i === 0 ? { ...s, elapsedSeconds: s.elapsedSeconds + 20 } : s));
    expect(verifyActivityIntegrity(activity, { storedSplits: tampered }).map((i) => i.code)).toContain('stored-split-mismatch');
  });

  it('keeps splits consistent across a pause', () => {
    const scenario = pauseResume();
    const { points, distanceMeters } = replayTrack(scenario.fixes, { segmentBreaksBefore: [scenario.resumeIndex] });
    const activeSeconds = 2 * (500 / 3);
    const activity: Activity = { id: 'p', startedAt: T0, endedAt: T0 + 3_000_000, distanceMeters, elapsedSeconds: activeSeconds, status: 'finished', points };
    expect(verifyActivityIntegrity(activity)).toEqual([]);
    void haversineDistanceMeters;
  });
});
