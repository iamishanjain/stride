import { GPSTrackFilter, replayTrack } from './GPSProcessor';
import { haversineDistanceMeters } from './DistanceCalculator';
import { DEFAULT_GPS_FILTER } from '../types/tracking.types';
import { badFirstFix, highSpeedRide, pauseResume, standingStill, tunnel, withSpike } from '../__fixtures__/tracks';

describe('GPSTrackFilter', () => {
  it('does not count the distance walked while paused (new segment on resume)', () => {
    const scenario = pauseResume();
    const { distanceMeters, points } = replayTrack(scenario.fixes, { segmentBreaksBefore: [scenario.resumeIndex] });
    expect(distanceMeters).toBeGreaterThan(scenario.recordedMeters * 0.995);
    expect(distanceMeters).toBeLessThan(scenario.recordedMeters * 1.005);
    expect(new Set(points.map((point) => point.segmentNumber)).size).toBe(2);
  });

  it('keeps tracking after a pause even when the user moved more than the jump limit while paused', () => {
    // Regression: the filter used to compare the first fix after resume with the last fix before
    // the pause, reject it as a >250 m jump, and then reject every later fix too.
    const scenario = pauseResume();
    const { points } = replayTrack(scenario.fixes, { segmentBreaksBefore: [scenario.resumeIndex] });
    expect(points.filter((point) => point.segmentNumber === 2).length).toBeGreaterThan(50);
  });

  it('drops a single GPS spike without breaking the track', () => {
    const { fixes, trueMeters } = withSpike();
    const { distanceMeters } = replayTrack(fixes);
    expect(distanceMeters).toBeGreaterThan(trueMeters * 0.99);
    expect(distanceMeters).toBeLessThan(trueMeters * 1.01);
  });

  it('keeps the distance covered through a 60 s tunnel', () => {
    const { fixes, totalMeters } = tunnel(60);
    expect(replayTrack(fixes).distanceMeters / totalMeters).toBeGreaterThan(0.99);
  });

  it('keeps the distance covered through a 5 minute tunnel (previously rejected as a >250 m jump forever)', () => {
    const { fixes, totalMeters } = tunnel(300);
    const { distanceMeters } = replayTrack(fixes);
    expect(distanceMeters / totalMeters).toBeGreaterThan(0.99);
  });

  it('recovers from a bad first fix by re-anchoring instead of discarding the whole activity', () => {
    const { fixes } = badFirstFix();
    const { distanceMeters, points } = replayTrack(fixes);
    expect(distanceMeters).toBeGreaterThan(20);
    expect(distanceMeters).toBeLessThan(60);
    expect(haversineDistanceMeters(points[0], fixes[0])).toBe(0);
  });

  it('does not wander while standing still', () => {
    const { distanceMeters, points } = replayTrack(standingStill(600));
    // Bounded by one accuracy radius (15 m), versus ~1 km of phantom distance with the old filter.
    expect(distanceMeters).toBeLessThan(20);
    expect(points.length).toBeLessThan(5);
  });

  it('rejects duplicate timestamps and out-of-order points', () => {
    const filter = new GPSTrackFilter();
    filter.startSegment();
    const first = filter.process({ latitude: 20, longitude: 80, timestamp: 10_000, accuracy: 5 });
    expect(first?.segmentStart).toBe(true);
    expect(filter.process({ latitude: 20.0005, longitude: 80, timestamp: 10_000, accuracy: 5 })).toBeNull();
    expect(filter.process({ latitude: 20.0005, longitude: 80, timestamp: 5_000, accuracy: 5 })).toBeNull();
    expect(filter.process({ latitude: 20.0005, longitude: 80, timestamp: 20_000, accuracy: 5 })?.distanceMeters).toBeGreaterThan(50);
  });

  it('numbers segments from 1 and restarts on reset', () => {
    const filter = new GPSTrackFilter();
    filter.startSegment();
    expect(filter.segmentNumber).toBe(1);
    filter.startSegment();
    expect(filter.segmentNumber).toBe(2);
    filter.reset();
    expect(filter.segmentNumber).toBe(0);
  });

  it('rejects vehicle speeds with the running profile but accepts them with a ride profile', () => {
    const ride = highSpeedRide(2000);
    expect(replayTrack(ride).distanceMeters).toBeLessThan(100);
    const rideConfig = { ...DEFAULT_GPS_FILTER, maxSpeedMetersPerSecond: 60, maxJumpMeters: 400 };
    expect(replayTrack(ride, { config: rideConfig }).distanceMeters).toBeGreaterThan(1990);
  });
});
