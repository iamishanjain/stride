import { GPSPoint } from '../../tracking/types/tracking.types';

type XY = { x: number; y: number };

/** Squared distance from p to the segment ab (planar). */
function segmentDistanceSquared(p: XY, a: XY, b: XY): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared));
  const cx = a.x + t * dx;
  const cy = a.y + t * dy;
  return (p.x - cx) ** 2 + (p.y - cy) ** 2;
}

/** Iterative Douglas–Peucker (no recursion, so a 50 000-point route cannot overflow the stack). Returns kept indices. */
function douglasPeuckerIndices(points: XY[], epsilon: number): number[] {
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  const epsilonSquared = epsilon * epsilon;
  while (stack.length) {
    const [start, end] = stack.pop()!;
    let maxDistance = 0;
    let index = -1;
    for (let i = start + 1; i < end; i += 1) {
      const distance = segmentDistanceSquared(points[i], points[start], points[end]);
      if (distance > maxDistance) {
        maxDistance = distance;
        index = i;
      }
    }
    if (index !== -1 && maxDistance > epsilonSquared) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }
  return points.flatMap((_, i) => (keep[i] ? [i] : []));
}

const METERS_PER_DEGREE = 111_320;

/**
 * Simplifies a route for drawing with Douglas–Peucker. Distances are in metres on a local flat plane, so
 * `toleranceMeters` means the same thing at any latitude. Segment boundaries (pauses) are never merged:
 * each segment is simplified on its own and keeps its first and last point.
 */
export function simplifyRoute<T extends Pick<GPSPoint, 'latitude' | 'longitude' | 'segmentNumber'>>(points: T[], toleranceMeters: number): T[] {
  if (points.length <= 2) return points;
  const latitude = points.reduce((sum, p) => sum + p.latitude, 0) / points.length;
  const lonScale = Math.cos((latitude * Math.PI) / 180);
  const result: T[] = [];
  let start = 0;
  while (start < points.length) {
    const segment = points[start].segmentNumber ?? 0;
    let end = start;
    while (end + 1 < points.length && (points[end + 1].segmentNumber ?? 0) === segment) end += 1;
    const slice = points.slice(start, end + 1);
    if (slice.length <= 2) result.push(...slice);
    else {
      const flat = slice.map((p) => ({ x: p.longitude * lonScale * METERS_PER_DEGREE, y: p.latitude * METERS_PER_DEGREE }));
      result.push(...douglasPeuckerIndices(flat, toleranceMeters).map((i) => slice[i]));
    }
    start = end + 1;
  }
  return result;
}

/**
 * Keeps at most `maxPoints` points by raising the tolerance until the route is small enough
 * (falls back to even sampling if the tolerance search cannot get there).
 */
export function simplifyToMaxPoints<T extends Pick<GPSPoint, 'latitude' | 'longitude' | 'segmentNumber'>>(points: T[], maxPoints: number): T[] {
  if (points.length <= maxPoints) return points;
  let tolerance = 0.5;
  let simplified = simplifyRoute(points, tolerance);
  for (let i = 0; i < 14 && simplified.length > maxPoints; i += 1) {
    tolerance *= 2;
    simplified = simplifyRoute(points, tolerance);
  }
  if (simplified.length <= maxPoints) return simplified;
  const step = simplified.length / maxPoints;
  const sampled = Array.from({ length: maxPoints }, (_, i) => simplified[Math.floor(i * step)]);
  sampled[sampled.length - 1] = simplified[simplified.length - 1];
  return sampled;
}
