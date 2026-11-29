import { classifyPoint, computeRouteDistance, haversineDistanceMeters, isAcceptablePoint } from './DistanceCalculator';
import { replayTrack } from './GPSProcessor';
import { DEFAULT_GPS_FILTER, GPSPoint } from '../types/tracking.types';
import { loop, offset, standingStill, straightLine } from '../__fixtures__/tracks';

const point = (latitude: number, longitude: number, timestamp: number, accuracy = 5): GPSPoint => ({
  latitude, longitude, timestamp, accuracy,
});

describe('haversineDistanceMeters', () => {
  it('matches reference distances', () => {
    const metersPerDegree = (6_371_000 * Math.PI) / 180;
    expect(haversineDistanceMeters({ latitude: 0, longitude: 0 }, { latitude: 1, longitude: 0 })).toBeCloseTo(metersPerDegree, 3);
    expect(haversineDistanceMeters({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 0.01 })).toBeCloseTo(1111.9, 0);
    // Paris -> London, published great-circle distance ~343.5 km
    const paris = { latitude: 48.8566, longitude: 2.3522 };
    const london = { latitude: 51.5074, longitude: -0.1278 };
    expect(haversineDistanceMeters(paris, london) / 343_500).toBeGreaterThan(0.995);
    expect(haversineDistanceMeters(paris, london) / 343_500).toBeLessThan(1.005);
  });

  it('is zero for identical points and symmetric', () => {
    const a = { latitude: 20, longitude: 80 };
    const b = { latitude: 20.01, longitude: 80.02 };
    expect(haversineDistanceMeters(a, a)).toBe(0);
    expect(haversineDistanceMeters(a, b)).toBeCloseTo(haversineDistanceMeters(b, a), 9);
  });

  it('handles the antimeridian and the poles without wrapping the long way round', () => {
    expect(haversineDistanceMeters({ latitude: 0, longitude: 179.9995 }, { latitude: 0, longitude: -179.9995 })).toBeCloseTo(111.19, 1);
    expect(haversineDistanceMeters({ latitude: 90, longitude: 0 }, { latitude: 90, longitude: 120 })).toBeCloseTo(0, 6);
  });
});

describe('track distance on fixtures', () => {
  it('measures a 3 km straight line within 0.1%', () => {
    const { distanceMeters } = replayTrack(straightLine(3000, 3));
    expect(distanceMeters).toBeGreaterThan(2997);
    expect(distanceMeters).toBeLessThan(3003);
  });

  it('measures a closed loop close to its circumference and ends where it started', () => {
    const fixes = loop(100, 3);
    const { distanceMeters, points } = replayTrack(fixes);
    const circumference = 2 * Math.PI * 100;
    // The polygon is inscribed in the circle, and jitter-gating skips a few points, so allow 1%.
    expect(distanceMeters / circumference).toBeGreaterThan(0.985);
    expect(distanceMeters / circumference).toBeLessThanOrEqual(1.0001);
    expect(haversineDistanceMeters(points[0], points[points.length - 1])).toBeLessThan(10);
  });

  it('does not accumulate distance while standing still with a noisy fix', () => {
    const { distanceMeters } = replayTrack(standingStill(10 * 60, { accuracy: 15, jitterMeters: 6 }));
    // Bounded by one accuracy radius (15 m), versus ~1 km of phantom distance with the old filter.
    expect(distanceMeters).toBeLessThan(20);
  });

  it('keeps slow walking (1 m/s, 2 s samples) that is below the minimum step', () => {
    const { distanceMeters } = replayTrack(straightLine(200, 1, { accuracy: 4 }));
    expect(distanceMeters).toBeGreaterThan(190);
    expect(distanceMeters).toBeLessThan(201);
  });

  it('computeRouteDistance never measures across segment boundaries', () => {
    const a = { ...offset(0, 0), timestamp: 0, segmentNumber: 1 };
    const b = { ...offset(100, 0), timestamp: 30_000, segmentNumber: 1 };
    const c = { ...offset(1000, 0), timestamp: 900_000, segmentNumber: 2 };
    const d = { ...offset(1100, 0), timestamp: 930_000, segmentNumber: 2 };
    expect(computeRouteDistance([a, b, c, d])).toBeCloseTo(200, 1);
  });
});

describe('classifyPoint', () => {
  it('rejects invalid input', () => {
    expect(classifyPoint(point(Number.NaN, 0, 1), undefined, DEFAULT_GPS_FILTER)).toBe('invalid');
    expect(classifyPoint(point(91, 0, 1), undefined, DEFAULT_GPS_FILTER)).toBe('invalid');
    expect(classifyPoint(point(0, 181, 1), undefined, DEFAULT_GPS_FILTER)).toBe('invalid');
    expect(classifyPoint(point(0, 0, Number.NaN), undefined, DEFAULT_GPS_FILTER)).toBe('invalid');
  });

  it('rejects poor accuracy, and demands a better fix to start a segment', () => {
    expect(classifyPoint(point(0, 0, 1, 120), undefined, DEFAULT_GPS_FILTER)).toBe('poor-accuracy');
    expect(classifyPoint(point(0, 0, 1, 60), undefined, DEFAULT_GPS_FILTER)).toBe('poor-accuracy');
    expect(classifyPoint(point(0, 0, 1, 20), undefined, DEFAULT_GPS_FILTER)).toBe('ok');
    expect(classifyPoint({ latitude: 0, longitude: 0, timestamp: 1 }, undefined, DEFAULT_GPS_FILTER)).toBe('ok');
  });

  it('rejects duplicate and out-of-order timestamps', () => {
    const previous = point(0, 0, 1000);
    expect(classifyPoint(point(0, 0.001, 1000), previous, DEFAULT_GPS_FILTER)).toBe('stale');
    expect(classifyPoint(point(0, 0.001, 500), previous, DEFAULT_GPS_FILTER)).toBe('stale');
  });

  it('rejects teleports and jitter', () => {
    expect(isAcceptablePoint(point(2, 2, 2000), point(0, 0, 1000), DEFAULT_GPS_FILTER)).toBe(false);
    expect(classifyPoint(point(0, 0.00001, 2000), point(0, 0, 1000), DEFAULT_GPS_FILTER)).toBe('jitter');
  });

  it('requires movement beyond the accuracy circle', () => {
    const previous = { ...point(0, 0, 0), accuracy: 20 };
    const fiveMetres = { ...offset(5, 0), timestamp: 2000, accuracy: 20 };
    expect(classifyPoint(fiveMetres, { ...previous, ...offset(0, 0) }, DEFAULT_GPS_FILTER)).toBe('jitter');
    const twentyFiveMetres = { ...offset(25, 0), timestamp: 6000, accuracy: 20 };
    expect(classifyPoint(twentyFiveMetres, { ...previous, ...offset(0, 0) }, DEFAULT_GPS_FILTER)).toBe('ok');
  });
});
