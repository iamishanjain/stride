import { LocationObject } from 'expo-location';
import { DEFAULT_GPS_FILTER, GPSFilterConfig, GPSPoint } from '../types/tracking.types';
import { classifyPoint, haversineDistanceMeters } from './DistanceCalculator';

export function toGPSPoint(location: LocationObject): GPSPoint {
  return {
    latitude: location.coords.latitude,
    longitude: location.coords.longitude,
    timestamp: location.timestamp,
    altitude: location.coords.altitude,
    accuracy: location.coords.accuracy,
    speed: location.coords.speed,
    heading: location.coords.heading,
  };
}

export type FilteredPoint = {
  point: GPSPoint & { segmentNumber: number };
  /** Distance to add to the activity total (0 for the first point of a segment). */
  distanceMeters: number;
  segmentStart: boolean;
};

/**
 * Stateful GPS noise filter. One instance per recording.
 *
 * - Distance is only measured between points of the same segment; call
 *   `startSegment()` on start and on every resume so the gap travelled while
 *   paused is never added to the total.
 * - Jitter and poor fixes never move the anchor, so slow movement still accumulates.
 * - After repeated implausible fixes (bad first fix, long tunnel) it re-anchors on a new
 *   segment instead of rejecting the rest of the activity.
 */
export class GPSTrackFilter {
  private previous: GPSPoint | undefined;
  private implausibleStreak = 0;
  private segment = 0;

  constructor(private readonly config: GPSFilterConfig = DEFAULT_GPS_FILTER) {}

  get segmentNumber(): number {
    return this.segment;
  }

  /** Forget everything, including the segment counter (new activity). */
  reset(): void {
    this.previous = undefined;
    this.implausibleStreak = 0;
    this.segment = 0;
  }

  /** Begin a new segment (start or resume). */
  startSegment(): void {
    this.previous = undefined;
    this.implausibleStreak = 0;
    this.segment += 1;
  }

  process(point: GPSPoint): FilteredPoint | null {
    if (this.segment === 0) this.startSegment();
    const verdict = classifyPoint(point, this.previous, this.config);

    if (verdict === 'implausible') {
      this.implausibleStreak += 1;
      if (this.implausibleStreak < this.config.reanchorAfterRejections) return null;
      this.startSegment();
      return this.accept(point, 0, true);
    }
    if (verdict !== 'ok') return null;

    this.implausibleStreak = 0;
    const distance = this.previous ? haversineDistanceMeters(this.previous, point) : 0;
    return this.accept(point, distance, this.previous === undefined);
  }

  private accept(point: GPSPoint, distanceMeters: number, segmentStart: boolean): FilteredPoint {
    const accepted = { ...point, segmentNumber: this.segment };
    this.previous = accepted;
    return { point: accepted, distanceMeters, segmentStart };
  }
}

/** Stateless single-point check kept for callers that manage their own anchor. */
export function processGPSPoint(
  location: LocationObject,
  previous: GPSPoint | undefined,
  config: GPSFilterConfig = DEFAULT_GPS_FILTER,
): GPSPoint | null {
  const point = toGPSPoint(location);
  return classifyPoint(point, previous, config) === 'ok' ? point : null;
}

/** Replays raw fixes through the filter exactly like the live recorder does. */
export function replayTrack(
  fixes: GPSPoint[],
  options: { config?: GPSFilterConfig; segmentBreaksBefore?: number[] } = {},
): { points: GPSPoint[]; distanceMeters: number } {
  const filter = new GPSTrackFilter(options.config);
  const breaks = new Set(options.segmentBreaksBefore ?? []);
  filter.startSegment();
  const points: GPSPoint[] = [];
  let distanceMeters = 0;
  fixes.forEach((fix, index) => {
    if (breaks.has(index)) filter.startSegment();
    const result = filter.process(fix);
    if (!result) return;
    points.push(result.point);
    distanceMeters += result.distanceMeters;
  });
  return { points, distanceMeters };
}
