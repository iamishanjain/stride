import { Coordinate, GPSPoint } from '../types/tracking.types';
import { haversineDistanceMeters } from './DistanceCalculator';

export type ColoredRouteSegment = { coordinates: Coordinate[]; color: string; speedMps: number };

/** Slow → fast: cool blue through yellow to red. `t` is clamped to [0, 1]. */
export function speedGradientColor(t: number): string {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  return `hsl(${Math.round(210 - clamped * 210)}, 85%, ${Math.round(48 + (1 - Math.abs(clamped - 0.5) * 2) * 4)}%)`;
}

const percentile = (sorted: number[], fraction: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * fraction)))];

/**
 * Splits a route into runs of similar speed so a map can draw each run as one coloured polyline.
 * Speeds are displacement / time per hop inside a segment; the colour scale uses the 5th–95th
 * percentile so one spike does not wash out the rest of the ride. Hops are never joined across segments.
 */
export function colorRouteBySpeed(points: GPSPoint[], buckets = 8): ColoredRouteSegment[] {
  const hops: { from: Coordinate; to: Coordinate; speed: number }[] = [];
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const point = points[index];
    if ((previous.segmentNumber ?? 0) !== (point.segmentNumber ?? 0)) continue;
    const seconds = (point.timestamp - previous.timestamp) / 1000;
    if (seconds <= 0) continue;
    hops.push({
      from: { latitude: previous.latitude, longitude: previous.longitude },
      to: { latitude: point.latitude, longitude: point.longitude },
      speed: haversineDistanceMeters(previous, point) / seconds,
    });
  }
  if (!hops.length) return [];
  const sorted = hops.map((hop) => hop.speed).sort((a, b) => a - b);
  const low = percentile(sorted, 0.05);
  const high = percentile(sorted, 0.95);
  const range = Math.max(high - low, 0.5);
  const bucketOf = (speed: number) => Math.min(buckets - 1, Math.max(0, Math.floor(((speed - low) / range) * buckets)));

  const result: ColoredRouteSegment[] = [];
  let currentBucket = -1;
  let speedSum = 0;
  hops.forEach((hop) => {
    const bucket = bucketOf(hop.speed);
    const last = result[result.length - 1];
    if (last && bucket === currentBucket && sameCoordinate(last.coordinates[last.coordinates.length - 1], hop.from)) {
      last.coordinates.push(hop.to);
      speedSum += hop.speed;
      last.speedMps = speedSum / (last.coordinates.length - 1);
    } else {
      currentBucket = bucket;
      speedSum = hop.speed;
      result.push({ coordinates: [hop.from, hop.to], color: speedGradientColor((bucket + 0.5) / buckets), speedMps: hop.speed });
    }
  });
  return result;
}

const sameCoordinate = (a: Coordinate, b: Coordinate) => a.latitude === b.latitude && a.longitude === b.longitude;
