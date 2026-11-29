import { GPSPoint } from '../types/tracking.types';

/**
 * Synthetic GPS tracks for accuracy tests. Offsets are in metres on a flat local grid around
 * BASE; conversion uses the same sphere radius as the haversine implementation so expected
 * distances are exact.
 */
export const EARTH_RADIUS_METERS = 6_371_000;
export const BASE = { latitude: 20, longitude: 80 };
export const T0 = Date.UTC(2026, 5, 1, 6, 0, 0);

const metersPerDegreeLat = (EARTH_RADIUS_METERS * Math.PI) / 180;
const metersPerDegreeLon = (latitude: number) => metersPerDegreeLat * Math.cos((latitude * Math.PI) / 180);

export function offset(eastMeters: number, northMeters: number): { latitude: number; longitude: number } {
  const latitude = BASE.latitude + northMeters / metersPerDegreeLat;
  return { latitude, longitude: BASE.longitude + eastMeters / metersPerDegreeLon(latitude) };
}

/** Deterministic pseudo-random numbers in [0, 1), so "noisy" fixtures never flake. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Options = { startTime?: number; intervalSeconds?: number; accuracy?: number; altitude?: (index: number) => number | null };

/** Straight line due east at constant speed. */
export function straightLine(totalMeters: number, speedMps: number, options: Options & { startEastMeters?: number } = {}): GPSPoint[] {
  const { startTime = T0, intervalSeconds = 2, accuracy = 5, startEastMeters = 0, altitude } = options;
  const steps = Math.round(totalMeters / (speedMps * intervalSeconds));
  return Array.from({ length: steps + 1 }, (_, index) => ({
    ...offset(startEastMeters + index * speedMps * intervalSeconds, 0),
    timestamp: startTime + index * intervalSeconds * 1000,
    accuracy,
    altitude: altitude ? altitude(index) : null,
  }));
}

/** A circular lap that ends where it began. */
export function loop(radiusMeters: number, speedMps: number, options: Options = {}): GPSPoint[] {
  const { startTime = T0, intervalSeconds = 1, accuracy = 5 } = options;
  const circumference = 2 * Math.PI * radiusMeters;
  const steps = Math.round(circumference / (speedMps * intervalSeconds));
  return Array.from({ length: steps + 1 }, (_, index) => {
    const angle = (index / steps) * 2 * Math.PI;
    return {
      ...offset(radiusMeters * Math.sin(angle), radiusMeters * (1 - Math.cos(angle))),
      timestamp: startTime + index * intervalSeconds * 1000,
      accuracy,
    };
  });
}

/** Phone lying on a table: the fix wanders inside its accuracy circle. */
export function standingStill(seconds: number, options: Options & { jitterMeters?: number; seed?: number } = {}): GPSPoint[] {
  const { startTime = T0, intervalSeconds = 2, accuracy = 15, jitterMeters = 6, seed = 7 } = options;
  const random = seeded(seed);
  return Array.from({ length: Math.floor(seconds / intervalSeconds) + 1 }, (_, index) => ({
    ...offset((random() - 0.5) * 2 * jitterMeters, (random() - 0.5) * 2 * jitterMeters),
    timestamp: startTime + index * intervalSeconds * 1000,
    accuracy,
  }));
}

/** Everything the "pause and resume" scenario needs. */
export function pauseResume(): { fixes: GPSPoint[]; resumeIndex: number; movedWhilePausedMeters: number; recordedMeters: number } {
  const first = straightLine(500, 3);
  const lastFirst = first[first.length - 1];
  const movedWhilePausedMeters = 400;
  const resumeTime = lastFirst.timestamp + 10 * 60 * 1000;
  const second = straightLine(500, 3, { startTime: resumeTime, startEastMeters: 500 + movedWhilePausedMeters });
  return { fixes: [...first, ...second], resumeIndex: first.length, movedWhilePausedMeters, recordedMeters: 1000 };
}

/** Tunnel: no fixes for `gapSeconds` while still moving at `speedMps`. */
export function tunnel(gapSeconds: number, speedMps = 3): { fixes: GPSPoint[]; gapMeters: number; totalMeters: number } {
  const before = straightLine(300, speedMps);
  const last = before[before.length - 1];
  const gapMeters = gapSeconds * speedMps;
  const after = straightLine(300, speedMps, {
    startTime: last.timestamp + gapSeconds * 1000,
    startEastMeters: 300 + gapMeters,
  });
  return { fixes: [...before, ...after], gapMeters, totalMeters: 600 + gapMeters };
}

/** A single bogus fix 5 km away in the middle of a clean 600 m track. */
export function withSpike(): { fixes: GPSPoint[]; trueMeters: number } {
  const fixes = straightLine(600, 3);
  const middle = Math.floor(fixes.length / 2);
  fixes.splice(middle, 0, {
    ...offset(5000, 5000),
    timestamp: fixes[middle - 1].timestamp + 1000,
    accuracy: 10,
  });
  return { fixes, trueMeters: 600 };
}

/** A bad first fix 2 km from where the person really is, followed by a genuine walk. */
export function badFirstFix(): { fixes: GPSPoint[]; genuineStepMeters: number } {
  const bogus: GPSPoint = { ...offset(2000, 0), timestamp: T0, accuracy: 20 };
  const walk = straightLine(60, 1.5, { startTime: T0 + 2000, intervalSeconds: 4 });
  return { fixes: [bogus, ...walk], genuineStepMeters: 6 };
}

/** Two-wheeler at ~90 km/h, for the ride-mode workstream. */
export function highSpeedRide(totalMeters = 5000, speedMps = 25): GPSPoint[] {
  return straightLine(totalMeters, speedMps, { intervalSeconds: 1, accuracy: 6 });
}

/**
 * A city ride: cruise, a red light (full stop), cruise again. Returns the raw points plus the exact
 * stop window so tests can assert on moving time. One fix per second.
 */
export function rideWithRedLight(options: { cruiseMps?: number; cruiseSeconds?: number; stopSeconds?: number } = {}): {
  points: GPSPoint[];
  stopStartMs: number;
  stopEndMs: number;
  distanceMeters: number;
} {
  const { cruiseMps = 12, cruiseSeconds = 60, stopSeconds = 40 } = options;
  const points: GPSPoint[] = [];
  let east = 0;
  let t = 0;
  const push = () => points.push({ ...offset(east, 0), timestamp: T0 + t * 1000, accuracy: 5, altitude: null });
  push();
  for (let i = 0; i < cruiseSeconds; i += 1) { t += 1; east += cruiseMps; push(); }
  const stopStartMs = T0 + t * 1000;
  // Standing still: GPS keeps reporting the same spot.
  for (let i = 0; i < stopSeconds; i += 1) { t += 1; push(); }
  const stopEndMs = T0 + t * 1000;
  for (let i = 0; i < cruiseSeconds; i += 1) { t += 1; east += cruiseMps; push(); }
  return { points, stopStartMs, stopEndMs, distanceMeters: east };
}
