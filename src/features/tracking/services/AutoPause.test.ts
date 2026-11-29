import { ACTIVITY_TYPES } from '../config/activityTypes';
import { rideWithRedLight, straightLine, T0 } from '../__fixtures__/tracks';
import { AutoPauseDetector, analyzeStops, stoppedOverlapSeconds } from './AutoPause';

const rule = ACTIVITY_TYPES.ride.autoPause!;

describe('AutoPauseDetector', () => {
  it('confirms a stop only after stopAfterSeconds below the stop speed', () => {
    const detector = new AutoPauseDetector(rule);
    expect(detector.observe(T0, T0 + 4000, 0)).toBeNull();
    expect(detector.isStopped).toBe(false);
    expect(detector.observe(T0 + 4000, T0 + 9000, 0)).toBe('stopped');
    expect(detector.isStopped).toBe(true);
  });

  it('dates the stop from when speed first dropped, not from confirmation', () => {
    const detector = new AutoPauseDetector(rule);
    detector.observe(T0, T0 + 5000, 0);
    detector.observe(T0 + 5000, T0 + 10000, 0);
    expect(detector.stoppedSince).toBe(T0);
  });

  it('does not stop for a brief slow-down', () => {
    const detector = new AutoPauseDetector(rule);
    detector.observe(T0, T0 + 5000, 0.2);
    detector.observe(T0 + 5000, T0 + 6000, 10);
    detector.observe(T0 + 6000, T0 + 12000, 0.2);
    expect(detector.stopCount).toBe(0);
  });

  it('has hysteresis: speed between stop and resume thresholds keeps the state', () => {
    const detector = new AutoPauseDetector(rule);
    detector.observe(T0, T0 + 10000, 0);
    expect(detector.isStopped).toBe(true);
    expect(detector.observe(T0 + 10000, T0 + 11000, 1.2)).toBeNull(); // between 1.0 and 1.5
    expect(detector.isStopped).toBe(true);
    expect(detector.observe(T0 + 11000, T0 + 12000, 2)).toBe('resumed');
    expect(detector.stops).toEqual([{ startedAt: T0, endedAt: T0 + 11000 }]);
  });

  it('confirms a stop from silence when the device stops reporting fixes', () => {
    const detector = new AutoPauseDetector(rule);
    detector.observe(T0, T0 + 1000, 0);
    expect(detector.tick(T0 + 5000)).toBeNull();
    expect(detector.tick(T0 + 10000)).toBe('stopped');
  });

  it('closeAt ends an open stop (manual pause / finish)', () => {
    const detector = new AutoPauseDetector(rule);
    detector.observe(T0, T0 + 10000, 0);
    detector.closeAt(T0 + 30000);
    expect(detector.isStopped).toBe(false);
    expect(detector.stoppedSeconds(T0 + 99000)).toBe(30);
    expect(detector.stopCount).toBe(1);
  });
});

describe('analyzeStops', () => {
  it('finds the red light in a ride and measures it', () => {
    const { points, stopStartMs, stopEndMs } = rideWithRedLight({ stopSeconds: 40 });
    const stops = analyzeStops(points, rule);
    expect(stops).toHaveLength(1);
    expect(stops[0].startedAt).toBe(stopStartMs);
    // The stop ends when the first moving interval begins.
    expect(stops[0].endedAt).toBe(stopEndMs);
  });

  it('finds nothing in a constant-speed ride', () => {
    expect(analyzeStops(straightLine(3000, 20, { intervalSeconds: 1 }), rule)).toEqual([]);
  });

  it('is disabled for types without an auto-pause rule', () => {
    expect(analyzeStops(rideWithRedLight().points, ACTIVITY_TYPES.running.autoPause)).toEqual([]);
  });

  it('never treats a manual pause (segment gap) as a stop', () => {
    const first = straightLine(600, 12, { intervalSeconds: 1 }).map((p) => ({ ...p, segmentNumber: 1 }));
    const second = straightLine(600, 12, { intervalSeconds: 1, startTime: T0 + 3_600_000, startEastMeters: 5000 }).map((p) => ({ ...p, segmentNumber: 2 }));
    expect(analyzeStops([...first, ...second], rule)).toEqual([]);
  });

  it('counts several lights separately', () => {
    const a = rideWithRedLight({ stopSeconds: 20 }).points;
    const last = a[a.length - 1];
    const b = rideWithRedLight({ stopSeconds: 25 }).points.map((p) => ({ ...p, timestamp: p.timestamp + (last.timestamp - T0) + 1000, longitude: p.longitude + (last.longitude - a[0].longitude) }));
    expect(analyzeStops([...a, ...b], rule)).toHaveLength(2);
  });
});

describe('stoppedOverlapSeconds', () => {
  it('sums the overlap with stops', () => {
    const stops = [{ startedAt: 10_000, endedAt: 20_000 }, { startedAt: 40_000, endedAt: 50_000 }];
    expect(stoppedOverlapSeconds(stops, 0, 15_000)).toBe(5);
    expect(stoppedOverlapSeconds(stops, 0, 100_000)).toBe(20);
    expect(stoppedOverlapSeconds(stops, 25_000, 35_000)).toBe(0);
  });
});
