import { Activity, GPSPoint } from '../types/tracking.types';
import { computeRouteDistance, haversineDistanceMeters } from './DistanceCalculator';
import { paceSecondsPerKm } from './PaceCalculator';
import { getActivityType } from '../config/activityTypes';
import { analyzeStops, StopInterval, stoppedOverlapSeconds } from './AutoPause';

export { formatPaceSeconds as formatPace } from './PaceCalculator';

export const SPLIT_DISTANCE_METERS = 1000;
/** A trailing split shorter than this is dropped (it would only show noise). */
export const MIN_PARTIAL_SPLIT_METERS = 10;
/** Altitude changes smaller than this (after smoothing) are treated as GPS/barometer noise. */
export const ELEVATION_DEAD_BAND_METERS = 2;
const ELEVATION_SMOOTHING_RADIUS = 2;

export type Split = {
  index: number;
  label: string;
  distanceMeters: number;
  /** Time spent inside this split. Gaps between segments (pauses) are excluded. */
  elapsedSeconds: number;
  /** `elapsedSeconds` minus time stopped at lights (equal to it when auto-pause is off). */
  movingSeconds: number;
  paceSecondsPerKm: number;
  /** Average moving speed of the split. */
  avgSpeedKmh: number;
  elevationGainMeters: number;
  isPartial: boolean;
};

export type ElevationStats = { gain: number; loss: number; max: number; min: number };

const segmentOf = (point: GPSPoint) => point.segmentNumber ?? 0;

// ---------------------------------------------------------------------------
// Elevation
// ---------------------------------------------------------------------------

/** Altitude per point: nulls are carried forward (never treated as 0 m), then smoothed. */
export function smoothAltitudes(points: GPSPoint[]): (number | null)[] {
  const raw: (number | null)[] = [];
  let last: number | null = null;
  for (const point of points) {
    const value = typeof point.altitude === 'number' && Number.isFinite(point.altitude) ? point.altitude : null;
    if (value != null) last = value;
    raw.push(value ?? last);
  }
  const firstKnown = raw.find((value) => value != null) ?? null;
  const filled = raw.map((value) => value ?? firstKnown);
  if (firstKnown == null) return filled;
  return filled.map((_, index) => {
    let sum = 0;
    let count = 0;
    for (let offset = -ELEVATION_SMOOTHING_RADIUS; offset <= ELEVATION_SMOOTHING_RADIUS; offset += 1) {
      const value = filled[index + offset];
      if (value != null) {
        sum += value;
        count += 1;
      }
    }
    return sum / count;
  });
}

/**
 * Per-point committed elevation change using a dead-band: movement only counts once the
 * smoothed altitude has drifted `ELEVATION_DEAD_BAND_METERS` away from the last committed level.
 */
function elevationChangesByPoint(points: GPSPoint[]): { gain: number; loss: number }[] {
  const altitudes = smoothAltitudes(points);
  const changes = points.map(() => ({ gain: 0, loss: 0 }));
  let reference: number | null = null;
  altitudes.forEach((altitude, index) => {
    if (altitude == null) return;
    if (reference == null) {
      reference = altitude;
      return;
    }
    const delta = altitude - reference;
    if (Math.abs(delta) >= ELEVATION_DEAD_BAND_METERS) {
      if (delta > 0) changes[index].gain = delta;
      else changes[index].loss = -delta;
      reference = altitude;
    }
  });
  return changes;
}

export function getElevationStats(points: GPSPoint[]): ElevationStats {
  const changes = elevationChangesByPoint(points);
  const altitudes = smoothAltitudes(points).filter((value): value is number => value != null);
  return {
    gain: changes.reduce((total, change) => total + change.gain, 0),
    loss: changes.reduce((total, change) => total + change.loss, 0),
    max: altitudes.length ? Math.max(...altitudes) : 0,
    min: altitudes.length ? Math.min(...altitudes) : 0,
  };
}

// ---------------------------------------------------------------------------
// Pace, speed, moving time
// ---------------------------------------------------------------------------

export function calculatePaceSamples(points: GPSPoint[]): number[] {
  return points.slice(1).flatMap((point, index) => {
    const previous = points[index];
    if (segmentOf(point) !== segmentOf(previous)) return [];
    const elapsed = (point.timestamp - previous.timestamp) / 1000;
    const distance = haversineDistanceMeters(previous, point);
    const pace = paceSecondsPerKm(distance, elapsed);
    return pace != null ? [pace] : [];
  });
}

/** Time covered by the recorded points, with gaps between segments excluded. */
export function computeTrackSeconds(points: GPSPoint[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    if (segmentOf(points[index]) !== segmentOf(points[index - 1])) continue;
    total += Math.max(0, (points[index].timestamp - points[index - 1].timestamp) / 1000);
  }
  return total;
}

/**
 * Highest sustained speed (m/s) over any window of at least `windowSeconds` inside one segment,
 * measured as displacement / time so GPS wobble does not inflate it.
 */
/** Displacement / time over the window of at least `windowSeconds` that ends at `end` (null if none). */
export function windowSpeedMps(points: GPSPoint[], end: number, windowSeconds = 10): number | null {
  if (end < 1 || end >= points.length) return null;
  let start = end - 1;
  while (start > 0
    && segmentOf(points[start - 1]) === segmentOf(points[end])
    && points[end].timestamp - points[start].timestamp < windowSeconds * 1000) {
    start -= 1;
  }
  if (segmentOf(points[start]) !== segmentOf(points[end])) return null;
  const seconds = (points[end].timestamp - points[start].timestamp) / 1000;
  if (seconds < windowSeconds) return null;
  // Displacement over the window, not the sum of every hop: hop-by-hop sums inflate with jitter.
  return haversineDistanceMeters(points[start], points[end]) / seconds;
}

/** Highest sustained speed (m/s) over any window of at least `windowSeconds` inside one segment. */
export function calculateMaxSpeedMps(points: GPSPoint[], windowSeconds = 10): number {
  let max = 0;
  for (let end = 1; end < points.length; end += 1) {
    max = Math.max(max, windowSpeedMps(points, end, windowSeconds) ?? 0);
  }
  return max;
}

// ---------------------------------------------------------------------------
// Splits
// ---------------------------------------------------------------------------

function splitLabel(distanceMeters: number, index: number, isPartial: boolean): string {
  if (!isPartial) return String(index);
  return (distanceMeters / 1000).toFixed(2);
}

/**
 * Kilometre splits. Boundaries are interpolated so every full split is exactly 1000 m,
 * nothing is measured across segment gaps, and split times exclude pauses.
 * Split distances always add up to `computeRouteDistance(points)`.
 */
export function calculateSplits(activity: Pick<Activity, 'points'>, options: { stops?: StopInterval[]; /** Split length in metres: 1000 (default) or a mile. */ splitMeters?: number } = {}): Split[] {
  const splitLength = options.splitMeters ?? SPLIT_DISTANCE_METERS;
  const points = activity.points;
  if (points.length < 2) return [];

  const elevation = elevationChangesByPoint(points);
  const splits: Split[] = [];
  let distance = 0;
  let seconds = 0;
  let moving = 0;
  let gain = 0;
  const stops = options.stops ?? [];

  const push = (distanceMeters: number, elapsedSeconds: number, movingSeconds: number, elevationGain: number, isPartial: boolean) => {
    const index = splits.length + 1;
    splits.push({
      index,
      label: splitLabel(distanceMeters, index, isPartial),
      distanceMeters,
      elapsedSeconds,
      movingSeconds,
      paceSecondsPerKm: elapsedSeconds / (distanceMeters / 1000),
      avgSpeedKmh: movingSeconds > 0 ? distanceMeters / 1000 / (movingSeconds / 3600) : 0,
      elevationGainMeters: elevationGain,
      isPartial,
    });
  };

  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const point = points[index];
    if (segmentOf(previous) !== segmentOf(point)) continue;
    const pairSeconds = Math.max(0, (point.timestamp - previous.timestamp) / 1000);
    let pairDistance = haversineDistanceMeters(previous, point);
    let remainingSeconds = pairSeconds;
    let remainingMoving = Math.max(0, pairSeconds - stoppedOverlapSeconds(stops, previous.timestamp, point.timestamp));
    gain += elevation[index].gain;

    while (pairDistance > 0 && distance + pairDistance >= splitLength - 1e-9) {
      const needed = splitLength - distance;
      const fraction = pairDistance > 0 ? needed / pairDistance : 0;
      const usedSeconds = remainingSeconds * fraction;
      const usedMoving = remainingMoving * fraction;
      push(splitLength, seconds + usedSeconds, moving + usedMoving, gain, false);
      distance = 0;
      seconds = 0;
      moving = 0;
      gain = 0;
      pairDistance -= needed;
      remainingSeconds -= usedSeconds;
      remainingMoving -= usedMoving;
    }
    distance += pairDistance;
    seconds += remainingSeconds;
    moving += remainingMoving;
  }

  if (distance >= MIN_PARTIAL_SPLIT_METERS && seconds > 0) push(distance, seconds, moving, gain, true);
  return splits;
}

// ---------------------------------------------------------------------------
// Summary and integrity
// ---------------------------------------------------------------------------

export type ActivitySummary = {
  distanceMeters: number;
  elapsedSeconds: number;
  avgPaceSecondsPerKm: number | null;
  bestPaceSecondsPerKm: number | null;
  avgSpeedMps: number | null;
  maxSpeedMps: number | null;
  elevationGainMeters: number;
  elevationLossMeters: number;
  /** Time actually moving: active time minus stops. Equals `elapsedSeconds` when the type has no auto-pause. */
  movingSeconds: number;
  stoppedSeconds: number;
  stopCount: number;
  avgMovingSpeedMps: number | null;
  stops: StopInterval[];
  splits: Split[];
};

/** Everything stored on a finished activity, derived from its points and recorded duration. */
export function summarizeActivity(
  activity: Pick<Activity, 'points' | 'distanceMeters' | 'elapsedSeconds'> & { sportType?: Activity['sportType'] },
): ActivitySummary {
  const type = getActivityType(activity.sportType);
  const stops = analyzeStops(activity.points, type.autoPause);
  const stoppedSeconds = Math.min(activity.elapsedSeconds, stops.reduce((total, stop) => total + (stop.endedAt - stop.startedAt) / 1000, 0));
  const movingSeconds = Math.max(0, activity.elapsedSeconds - stoppedSeconds);
  const splits = calculateSplits(activity, { stops });
  const elevation = getElevationStats(activity.points);
  const fullSplits = splits.filter((split) => !split.isPartial);
  const maxSpeed = calculateMaxSpeedMps(activity.points);
  return {
    distanceMeters: activity.distanceMeters,
    elapsedSeconds: activity.elapsedSeconds,
    avgPaceSecondsPerKm: paceSecondsPerKm(activity.distanceMeters, activity.elapsedSeconds),
    bestPaceSecondsPerKm: fullSplits.length ? Math.min(...fullSplits.map((split) => split.paceSecondsPerKm)) : null,
    avgSpeedMps: activity.elapsedSeconds > 0 && activity.distanceMeters > 0 ? activity.distanceMeters / activity.elapsedSeconds : null,
    maxSpeedMps: maxSpeed > 0 ? maxSpeed : null,
    elevationGainMeters: elevation.gain,
    elevationLossMeters: elevation.loss,
    movingSeconds,
    stoppedSeconds,
    stopCount: stops.length,
    avgMovingSpeedMps: movingSeconds > 0 && activity.distanceMeters > 0 ? activity.distanceMeters / movingSeconds : null,
    stops,
    splits,
  };
}

export type IntegrityIssue = { code: string; message: string; expected?: number; actual?: number };

export type IntegrityOptions = {
  /** Allowed drift between stored and recomputed distance, metres. */
  distanceToleranceMeters?: number;
  /** Time before the first and after the last stored fix that has no points, seconds. */
  uncoveredSecondsTolerance?: number;
  storedSplits?: { splitNumber: number; distanceMeters: number; elapsedSeconds: number }[];
};

/**
 * Recomputes distance, time and splits from the raw points and reports every disagreement with
 * the values stored on the activity. An empty array means the activity is internally consistent.
 */
export function verifyActivityIntegrity(
  activity: Pick<Activity, 'points' | 'distanceMeters' | 'elapsedSeconds' | 'startedAt' | 'endedAt'>,
  options: IntegrityOptions = {},
): IntegrityIssue[] {
  const { distanceToleranceMeters = 1, uncoveredSecondsTolerance = 30 } = options;
  const issues: IntegrityIssue[] = [];

  for (const [name, value] of [['distanceMeters', activity.distanceMeters], ['elapsedSeconds', activity.elapsedSeconds]] as const) {
    if (!Number.isFinite(value) || value < 0) issues.push({ code: 'invalid-total', message: `${name} is ${value}`, actual: value });
  }
  if (issues.length) return issues;

  const { points } = activity;
  points.forEach((point, index) => {
    if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)
      || Math.abs(point.latitude) > 90 || Math.abs(point.longitude) > 180) {
      issues.push({ code: 'invalid-coordinate', message: `point ${index} has an invalid coordinate` });
    }
    const previous = points[index - 1];
    if (previous && segmentOf(previous) === segmentOf(point) && point.timestamp <= previous.timestamp) {
      issues.push({ code: 'timestamp-order', message: `point ${index} is not after point ${index - 1} in its segment` });
    }
  });

  const routeDistance = computeRouteDistance(points);
  if (Math.abs(routeDistance - activity.distanceMeters) > distanceToleranceMeters) {
    issues.push({ code: 'distance-mismatch', message: 'stored distance differs from the distance recomputed from points', expected: routeDistance, actual: activity.distanceMeters });
  }

  if (activity.endedAt != null) {
    const wallClock = (activity.endedAt - activity.startedAt) / 1000;
    if (activity.elapsedSeconds > wallClock + 1) {
      issues.push({ code: 'time-exceeds-wall-clock', message: 'active time is longer than the wall-clock duration', expected: wallClock, actual: activity.elapsedSeconds });
    }
  }

  const splits = calculateSplits({ points });
  const splitDistance = splits.reduce((total, split) => total + split.distanceMeters, 0);
  if (Math.abs(splitDistance - routeDistance) > Math.max(distanceToleranceMeters, MIN_PARTIAL_SPLIT_METERS)) {
    issues.push({ code: 'splits-distance', message: 'splits do not add up to the route distance', expected: routeDistance, actual: splitDistance });
  }
  splits.filter((split) => !split.isPartial).forEach((split) => {
    if (Math.abs(split.distanceMeters - SPLIT_DISTANCE_METERS) > 0.01) {
      issues.push({ code: 'split-length', message: `split ${split.index} is not 1000 m`, expected: SPLIT_DISTANCE_METERS, actual: split.distanceMeters });
    }
  });
  const splitSeconds = splits.reduce((total, split) => total + split.elapsedSeconds, 0);
  if (points.length >= 2) {
    if (splitSeconds > activity.elapsedSeconds + 1) {
      issues.push({ code: 'splits-time-exceeds-total', message: 'split times add up to more than the active time', expected: activity.elapsedSeconds, actual: splitSeconds });
    } else if (activity.elapsedSeconds - splitSeconds > uncoveredSecondsTolerance + MIN_PARTIAL_SPLIT_METERS) {
      issues.push({ code: 'splits-time-gap', message: 'a large part of the active time has no recorded GPS points', expected: activity.elapsedSeconds, actual: splitSeconds });
    }
  }

  if (options.storedSplits) {
    const expectedFull = splits.length;
    if (options.storedSplits.length !== expectedFull) {
      issues.push({ code: 'stored-splits-count', message: 'stored split count differs from recomputed splits', expected: expectedFull, actual: options.storedSplits.length });
    } else {
      options.storedSplits.forEach((stored) => {
        const recomputed = splits[stored.splitNumber - 1];
        if (!recomputed || Math.abs(recomputed.distanceMeters - stored.distanceMeters) > 0.5
          || Math.abs(recomputed.elapsedSeconds - stored.elapsedSeconds) > 0.5) {
          issues.push({ code: 'stored-split-mismatch', message: `stored split ${stored.splitNumber} differs from recomputed split` });
        }
      });
    }
  }
  return issues;
}
