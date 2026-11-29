import { ACTIVITY_TYPES, getActivityType, RIDE_GPS_FILTER } from '../config/activityTypes';
import { highSpeedRide, offset, rideWithRedLight } from '../__fixtures__/tracks';
import { calculateMaxSpeedMps, summarizeActivity, verifyActivityIntegrity } from './ActivityAnalytics';
import { computeRouteDistance } from './DistanceCalculator';
import { replayTrack } from './GPSProcessor';
import { colorRouteBySpeed, speedGradientColor } from './RouteColoring';
import { formatSpeedKmh } from './PaceCalculator';

describe('activity type config', () => {
  it('falls back to running for unknown or legacy types', () => {
    expect(getActivityType(undefined).id).toBe('running');
    expect(getActivityType(null).id).toBe('running');
    expect(getActivityType('walking').id).toBe('running');
    expect(getActivityType('ride').id).toBe('ride');
  });

  it('ride is speed-based with auto-pause; run is pace-based without', () => {
    expect(ACTIVITY_TYPES.ride.primaryMetric).toBe('speed');
    expect(ACTIVITY_TYPES.ride.autoPause).not.toBeNull();
    expect(ACTIVITY_TYPES.running.primaryMetric).toBe('pace');
    expect(ACTIVITY_TYPES.running.autoPause).toBeNull();
  });

  it('the jump guard is physically consistent with the max speed', () => {
    expect(RIDE_GPS_FILTER.maxJumpMeters).toBeGreaterThanOrEqual(RIDE_GPS_FILTER.maxSpeedMetersPerSecond * RIDE_GPS_FILTER.maxJumpWindowSeconds);
  });
});

describe('ride GPS profile', () => {
  it('keeps every fix of a 90 km/h ride (the running filter would reject all of it)', () => {
    const fixes = highSpeedRide(5000, 25);
    const ride = replayTrack(fixes, { config: RIDE_GPS_FILTER });
    expect(ride.points.length).toBe(fixes.length);
    expect(ride.distanceMeters).toBeCloseTo(computeRouteDistance(fixes), 3);

    const asRun = replayTrack(fixes, { config: ACTIVITY_TYPES.running.gpsFilter });
    expect(asRun.distanceMeters).toBeLessThan(ride.distanceMeters / 10);
  });

  it('still rejects a teleporting spike at ride speed', () => {
    const fixes = highSpeedRide(2000, 25);
    // A fix 8 km away one second after fix 40: physically impossible (8000 m/s), not a jump the guard must tolerate.
    fixes.splice(41, 0, { ...offset(8000, 8000), timestamp: fixes[40].timestamp + 500, accuracy: 10 });
    const { points } = replayTrack(fixes, { config: RIDE_GPS_FILTER });
    expect(points).toHaveLength(fixes.length - 1);
    expect(Math.abs(computeRouteDistance(points) - 2000)).toBeLessThan(1);
  });
});

describe('ride analytics', () => {
  const ride = rideWithRedLight({ cruiseMps: 12, cruiseSeconds: 60, stopSeconds: 40 });
  const elapsed = 160; // 60 + 40 + 60 seconds of wall clock
  const summary = summarizeActivity({ points: ride.points, distanceMeters: ride.distanceMeters, elapsedSeconds: elapsed, sportType: 'ride' });

  it('excludes the stop from moving time and counts it', () => {
    expect(summary.stopCount).toBe(1);
    expect(summary.stoppedSeconds).toBeCloseTo(40, 6);
    expect(summary.movingSeconds).toBeCloseTo(120, 6);
  });

  it('average moving speed uses moving time, not total time', () => {
    expect(summary.avgMovingSpeedMps).toBeCloseTo(12, 6); // 1440 m / 120 s
    expect(summary.avgSpeedMps).toBeCloseTo(1440 / 160, 6); // including the stop
    expect(formatSpeedKmh(summary.avgMovingSpeedMps)).toBe('43.2');
  });

  it('max speed is the cruising speed, not an inflated hop sum', () => {
    expect(summary.maxSpeedMps).toBeCloseTo(12, 3);
    expect(calculateMaxSpeedMps(highSpeedRide(2000, 25))).toBeCloseTo(25, 3);
  });

  it('is never reported when the ride is shorter than the speed window', () => {
    const short = highSpeedRide(100, 25);
    expect(calculateMaxSpeedMps(short)).toBe(0);
  });

  it('split speed uses moving time and excludes the red light', () => {
    // 1 km split ends 1000 m in: that is entirely before the light (cruise = 720 m)... so use a long one.
    const long = rideWithRedLight({ cruiseMps: 12, cruiseSeconds: 200, stopSeconds: 60 });
    const total = 400 + 60;
    const s = summarizeActivity({ points: long.points, distanceMeters: long.distanceMeters, elapsedSeconds: total, sportType: 'ride' });
    const full = s.splits.filter((split) => !split.isPartial);
    expect(full.length).toBeGreaterThanOrEqual(2);
    // The split containing the red light is slower by elapsed time but not by moving speed.
    full.forEach((split) => expect(split.avgSpeedKmh).toBeCloseTo(12 * 3.6, 1));
    const withStop = full.find((split) => split.elapsedSeconds > split.movingSeconds + 1);
    expect(withStop).toBeDefined();
    expect(withStop!.elapsedSeconds - withStop!.movingSeconds).toBeCloseTo(60, 3);
    // Moving time over all splits plus the partial one equals total moving time.
    expect(s.splits.reduce((t, split) => t + split.movingSeconds, 0)).toBeCloseTo(s.movingSeconds, 3);
  });

  it('a run has no auto-pause: moving time equals active time', () => {
    const asRun = summarizeActivity({ points: ride.points, distanceMeters: ride.distanceMeters, elapsedSeconds: elapsed, sportType: 'running' });
    expect(asRun.stopCount).toBe(0);
    expect(asRun.movingSeconds).toBe(elapsed);
  });

  it('passes the integrity checker', () => {
    expect(verifyActivityIntegrity({ points: ride.points, distanceMeters: ride.distanceMeters, elapsedSeconds: elapsed, startedAt: ride.points[0].timestamp, endedAt: ride.points[ride.points.length - 1].timestamp })).toEqual([]);
  });
});

describe('speed-coloured route', () => {
  it('colours slow and fast stretches differently and keeps every hop', () => {
    const { points } = rideWithRedLight();
    const segments = colorRouteBySpeed(points);
    expect(new Set(segments.map((segment) => segment.color)).size).toBeGreaterThan(1);
    const hops = segments.reduce((total, segment) => total + segment.coordinates.length - 1, 0);
    expect(hops).toBe(points.length - 1);
  });

  it('never joins hops across segments', () => {
    const { points } = rideWithRedLight();
    const split = points.map((point, index) => ({ ...point, segmentNumber: index < 70 ? 1 : 2 }));
    const hops = colorRouteBySpeed(split).reduce((total, segment) => total + segment.coordinates.length - 1, 0);
    expect(hops).toBe(points.length - 2);
  });

  it('gradient is slow→fast and clamped', () => {
    expect(speedGradientColor(-5)).toBe(speedGradientColor(0));
    expect(speedGradientColor(9)).toBe(speedGradientColor(1));
    expect(speedGradientColor(0)).not.toBe(speedGradientColor(1));
  });
});

describe('formatSpeedKmh', () => {
  it('formats and guards', () => {
    expect(formatSpeedKmh(10)).toBe('36.0');
    expect(formatSpeedKmh(10, 0)).toBe('36');
    expect(formatSpeedKmh(null)).toBe('--');
    expect(formatSpeedKmh(-1)).toBe('--');
    expect(formatSpeedKmh(NaN)).toBe('--');
  });
});
