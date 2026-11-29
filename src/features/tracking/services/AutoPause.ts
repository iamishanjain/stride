import type { AutoPauseRule } from '../config/activityTypes';
import { GPSPoint } from '../types/tracking.types';
import { haversineDistanceMeters } from './DistanceCalculator';

export type StopInterval = { startedAt: number; endedAt: number };
export type AutoPauseEvent = 'stopped' | 'resumed' | null;

/**
 * Stop/go state machine shared by the live recorder and the post-run analysis, so the "Stopped"
 * banner and the stored moving time can never disagree about what counted as a stop.
 *
 * A stop is confirmed once speed has stayed below `stopSpeedMps` for `stopAfterSeconds`. It is dated
 * from the moment speed first dropped (not from confirmation), so a 40 s red light costs 40 s of
 * moving time, not 32 s. It ends when speed rises above `resumeSpeedMps`.
 */
export class AutoPauseDetector {
  private belowSince: number | null = null;
  private stoppedAt: number | null = null;
  private lastTimestamp: number | null = null;
  readonly stops: StopInterval[] = [];

  constructor(private readonly rule: AutoPauseRule) {}

  get isStopped(): boolean {
    return this.stoppedAt != null;
  }

  /** When the current stop began (retroactive), or null. */
  get stoppedSince(): number | null {
    return this.stoppedAt;
  }

  get stopCount(): number {
    return this.stops.length + (this.isStopped ? 1 : 0);
  }

  /** Seconds of completed stops only. */
  get closedStopSeconds(): number {
    return this.stops.reduce((total, stop) => total + (stop.endedAt - stop.startedAt) / 1000, 0);
  }

  /** Seconds spent stopped, counting an open stop up to `now`. */
  stoppedSeconds(now: number): number {
    return this.closedStopSeconds + (this.stoppedAt != null ? Math.max(0, now - this.stoppedAt) / 1000 : 0);
  }

  /** Feed the average speed over [startMs, endMs]. */
  observe(startMs: number, endMs: number, speedMps: number): AutoPauseEvent {
    this.lastTimestamp = endMs;
    if (!Number.isFinite(speedMps) || endMs < startMs) return null;
    if (speedMps >= this.rule.resumeSpeedMps) {
      this.belowSince = null;
      if (this.stoppedAt == null) return null;
      this.stops.push({ startedAt: this.stoppedAt, endedAt: Math.max(this.stoppedAt, startMs) });
      this.stoppedAt = null;
      return 'resumed';
    }
    if (speedMps < this.rule.stopSpeedMps) {
      if (this.stoppedAt != null) return null;
      this.belowSince ??= startMs;
      if ((endMs - this.belowSince) / 1000 >= this.rule.stopAfterSeconds) {
        this.stoppedAt = this.belowSince;
        return 'stopped';
      }
    }
    return null;
  }

  /**
   * Call periodically. Between fixes (stationary devices stop reporting) silence of at least
   * `stopAfterSeconds` counts as standing still.
   */
  tick(nowMs: number): AutoPauseEvent {
    if (this.lastTimestamp == null || this.stoppedAt != null) return null;
    if ((nowMs - this.lastTimestamp) / 1000 < this.rule.stopAfterSeconds) return null;
    return this.observe(this.lastTimestamp, nowMs, 0);
  }

  /** The recording ended or a new segment (pause/resume) begins: close any open stop. */
  closeAt(endMs: number): void {
    if (this.stoppedAt != null) {
      this.stops.push({ startedAt: this.stoppedAt, endedAt: Math.max(this.stoppedAt, endMs) });
      this.stoppedAt = null;
    }
    this.belowSince = null;
    this.lastTimestamp = null;
  }

  /** Forget the last fix without closing anything (used when a segment starts). */
  clearLastFix(): void {
    this.lastTimestamp = null;
    this.belowSince = null;
  }
}

/** Stops found in a finished track. Never spans segments (manual pauses are not stops). */
export function analyzeStops(points: GPSPoint[], rule: AutoPauseRule | null): StopInterval[] {
  if (!rule || points.length < 2) return [];
  const detector = new AutoPauseDetector(rule);
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const point = points[index];
    if ((previous.segmentNumber ?? 0) !== (point.segmentNumber ?? 0)) {
      detector.closeAt(previous.timestamp);
      continue;
    }
    const seconds = (point.timestamp - previous.timestamp) / 1000;
    if (seconds <= 0) continue;
    detector.observe(previous.timestamp, point.timestamp, haversineDistanceMeters(previous, point) / seconds);
  }
  detector.closeAt(points[points.length - 1].timestamp);
  return detector.stops;
}

/** Seconds of [startMs, endMs] that fall inside any stop. */
export function stoppedOverlapSeconds(stops: StopInterval[], startMs: number, endMs: number): number {
  let total = 0;
  for (const stop of stops) {
    const overlap = Math.min(endMs, stop.endedAt) - Math.max(startMs, stop.startedAt);
    if (overlap > 0) total += overlap;
  }
  return total / 1000;
}
