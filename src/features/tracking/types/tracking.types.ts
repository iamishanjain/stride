export type TrackingStatus = 'idle' | 'recording' | 'paused' | 'finishing' | 'finished';

export type Coordinate = {
  latitude: number;
  longitude: number;
};

export type GPSPoint = Coordinate & {
  id?: number;
  timestamp: number;
  altitude?: number | null;
  accuracy?: number | null;
  speed?: number | null;
  heading?: number | null;
  segmentNumber?: number;
  heartRate?: number | null;
  powerWatts?: number | null;
  cadence?: number | null;
  temperature?: number | null;
};

/** Activity types Stride can record. Behaviour per type lives in `config/activityTypes.ts`. */
export type ActivityTypeId = 'running' | 'ride';

export type Activity = {
  id: string;
  /** Defaults to `running` for activities recorded before ride mode existed. */
  sportType?: ActivityTypeId;
  /** User-edited title; the UI falls back to a generated one ("Morning Run"). */
  title?: string | null;
  notes?: string | null;
  /** "City, Region" of the start point, resolved lazily. Empty string = tried and found nothing. */
  placeName?: string | null;
  liked?: boolean;
  commentCount?: number;
  startedAt: number;
  endedAt?: number;
  distanceMeters: number;
  /**
   * Active duration in seconds: wall-clock time minus manual pauses.
   * Pace, speed and every "time" shown in the UI are derived from this value.
   */
  elapsedSeconds: number;
  status: TrackingStatus;
  points: GPSPoint[];
  /** Seconds spent auto-paused (stopped at a light). `elapsedSeconds - stoppedSeconds` is moving time. */
  stoppedSeconds?: number;
  stopCount?: number;
  /** Stored summary values (present on activities loaded from the database). */
  movingSeconds?: number;
  maxSpeedMps?: number | null;
  avgMovingSpeedMps?: number | null;
};

export type GPSFilterConfig = {
  /** Fixes with a worse reported accuracy (metres) are discarded. */
  maxAccuracyMeters: number;
  /** The first fix of a segment must be at least this accurate, it anchors all later distance. */
  maxStartAccuracyMeters: number;
  /** Spike guard: a jump longer than this within `maxJumpWindowSeconds` is rejected. */
  maxJumpMeters: number;
  maxJumpWindowSeconds: number;
  maxSpeedMetersPerSecond: number;
  /** Movement below this distance from the last accepted fix is treated as noise. */
  minMovementMeters: number;
  /**
   * Movement must also exceed this multiple of the reported accuracy radius, so that a
   * stationary phone with a 15 m accuracy circle does not "walk" around its error circle.
   */
  accuracyMovementFactor: number;
  /** After this many consecutive implausible fixes the filter re-anchors on the newest one. */
  reanchorAfterRejections: number;
};

export const DEFAULT_GPS_FILTER: GPSFilterConfig = {
  maxAccuracyMeters: 80,
  maxStartAccuracyMeters: 35,
  maxJumpMeters: 250,
  maxJumpWindowSeconds: 30,
  maxSpeedMetersPerSecond: 15,
  minMovementMeters: 3,
  accuracyMovementFactor: 1,
  reanchorAfterRejections: 5,
};
