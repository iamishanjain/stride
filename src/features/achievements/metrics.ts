import { GPSPoint } from '../tracking/types/tracking.types';
import { haversineDistanceMeters } from '../tracking/services/DistanceCalculator';

export const WINDOW_METERS = { best1k: 1000, best5k: 5000, best10k: 10_000 } as const;

export type WindowBests = { best1kSeconds: number | null; best5kSeconds: number | null; best10kSeconds: number | null };

/**
 * Fastest time (seconds) to cover `targetMeters` continuously inside one segment, or null if no segment is
 * long enough. Window edges are interpolated between fixes, so the answer is exact for a constant-speed track.
 * Windows never span a pause: each segment is searched on its own.
 */
export function fastestWindowSeconds(points: GPSPoint[], targetMeters: number): number | null {
  let best: number | null = null;
  let start = 0;
  while (start < points.length) {
    const segment = points[start].segmentNumber ?? 0;
    let end = start;
    while (end + 1 < points.length && (points[end + 1].segmentNumber ?? 0) === segment) end += 1;
    const found = fastestInSegment(points.slice(start, end + 1), targetMeters);
    if (found != null && (best == null || found < best)) best = found;
    start = end + 1;
  }
  return best;
}

function fastestInSegment(points: GPSPoint[], target: number): number | null {
  if (points.length < 2) return null;
  const cumulative = [0];
  for (let i = 1; i < points.length; i += 1) cumulative.push(cumulative[i - 1] + haversineDistanceMeters(points[i - 1], points[i]));
  if (cumulative[cumulative.length - 1] < target) return null;

  let best: number | null = null;
  let low = 0;
  for (let high = 1; high < points.length; high += 1) {
    if (cumulative[high] < target) continue;
    const startDistance = cumulative[high] - target;
    // Largest `low` with cumulative[low] <= startDistance (monotone, so the pointer only moves forward).
    while (low + 1 < high && cumulative[low + 1] <= startDistance) low += 1;
    const span = cumulative[low + 1] - cumulative[low];
    const fraction = span > 0 ? (startDistance - cumulative[low]) / span : 0;
    const startTime = points[low].timestamp + (points[low + 1].timestamp - points[low].timestamp) * fraction;
    const seconds = (points[high].timestamp - startTime) / 1000;
    if (seconds > 0 && (best == null || seconds < best)) best = seconds;
  }
  return best;
}

export function computeWindowBests(points: GPSPoint[]): WindowBests {
  return {
    best1kSeconds: fastestWindowSeconds(points, WINDOW_METERS.best1k),
    best5kSeconds: fastestWindowSeconds(points, WINDOW_METERS.best5k),
    best10kSeconds: fastestWindowSeconds(points, WINDOW_METERS.best10k),
  };
}
