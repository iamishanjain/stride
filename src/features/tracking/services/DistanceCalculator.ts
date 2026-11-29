import { Coordinate, GPSPoint, GPSFilterConfig } from '../types/tracking.types';

const EARTH_RADIUS_METERS = 6_371_000;

export function haversineDistanceMeters(a: Coordinate, b: Coordinate): number {
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const deltaLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const deltaLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const value =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return EARTH_RADIUS_METERS * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

export function isValidCoordinate(point: Coordinate): boolean {
  return (
    Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude) &&
    point.latitude >= -90 &&
    point.latitude <= 90 &&
    point.longitude >= -180 &&
    point.longitude <= 180
  );
}

export type PointVerdict =
  | 'ok'
  | 'invalid'
  | 'poor-accuracy'
  | 'stale'
  | 'jitter'
  | 'implausible';

/**
 * Decides whether `point` should extend the track that currently ends at `previous`.
 * `previous` must be the last *accepted* point of the current segment (or undefined
 * when the point starts a segment).
 */
export function classifyPoint(
  point: GPSPoint,
  previous: GPSPoint | undefined,
  config: GPSFilterConfig,
): PointVerdict {
  if (!isValidCoordinate(point) || !Number.isFinite(point.timestamp)) return 'invalid';
  if (point.accuracy != null && (!Number.isFinite(point.accuracy) || point.accuracy < 0 || point.accuracy > config.maxAccuracyMeters)) {
    return 'poor-accuracy';
  }
  if (!previous) {
    return point.accuracy != null && point.accuracy > config.maxStartAccuracyMeters ? 'poor-accuracy' : 'ok';
  }
  if (point.timestamp <= previous.timestamp) return 'stale';

  const distance = haversineDistanceMeters(previous, point);
  const seconds = (point.timestamp - previous.timestamp) / 1000;
  if (distance / seconds > config.maxSpeedMetersPerSecond) return 'implausible';
  if (distance > config.maxJumpMeters && seconds <= config.maxJumpWindowSeconds) return 'implausible';

  const accuracy = Math.max(point.accuracy ?? 0, previous.accuracy ?? 0);
  const threshold = Math.max(config.minMovementMeters, accuracy * config.accuracyMovementFactor);
  if (distance < threshold) return 'jitter';
  return 'ok';
}

export function isAcceptablePoint(
  point: GPSPoint,
  previous: GPSPoint | undefined,
  config: GPSFilterConfig,
): boolean {
  return classifyPoint(point, previous, config) === 'ok';
}

/** Distance between consecutive points of the same segment. No filtering is applied. */
export function computeRouteDistance(points: GPSPoint[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const point = points[index];
    if ((previous.segmentNumber ?? 0) !== (point.segmentNumber ?? 0)) continue;
    total += haversineDistanceMeters(previous, point);
  }
  return total;
}
