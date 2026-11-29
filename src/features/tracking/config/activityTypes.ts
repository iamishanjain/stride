import * as Location from 'expo-location';
import type { IconName } from '../../../ui/Icon';
import { ActivityTypeId, DEFAULT_GPS_FILTER, GPSFilterConfig } from '../types/tracking.types';

/** When the recorder decides you have stopped (traffic light) and when you are moving again. */
export type AutoPauseRule = {
  /** Below this speed (m/s) you are "stopped". */
  stopSpeedMps: number;
  /** Must be below `stopSpeedMps` for this long before a stop is confirmed. */
  stopAfterSeconds: number;
  /** Above this speed (m/s) a stop ends. Higher than `stopSpeedMps` so noise cannot flap the state. */
  resumeSpeedMps: number;
};

export type PrimaryMetric = 'pace' | 'speed';

export type ActivityTypeConfig = {
  id: ActivityTypeId;
  label: string;
  /** Verb used on the start button: "Start run", "Start ride". */
  noun: string;
  icon: IconName;
  tagline: string;
  primaryMetric: PrimaryMetric;
  /** Auto-pause is only enabled for types that stop and go (null = never). */
  autoPause: AutoPauseRule | null;
  gpsFilter: GPSFilterConfig;
  location: {
    accuracy: Location.Accuracy;
    distanceIntervalMeters: number;
    timeIntervalMs: number;
    /** For the background location task (iOS); `watchPositionAsync` ignores it. */
    activityType: Location.ActivityType;
  };
  /** Map zoom (latitude span in degrees) follows speed: tight when slow, wider when fast. */
  mapZoom: { slowDelta: number; fastDelta: number; slowSpeedMps: number; fastSpeedMps: number };
  /** Colour the route by speed (slow → fast) on maps. */
  speedColoredRoute: boolean;
  /** Keep the screen awake and show large glanceable stats while recording. */
  glanceableDefault: boolean;
  /** Shown once, before the first activity of this type. */
  disclaimer: string | null;
  /** Safety gates that must pass before the activity can start. */
  safety: { helmetCheck: boolean };
  /** Calories are only shown for types with a trustworthy estimate. */
  showCalories: false;
};

const KMH = 3.6;

export const RIDE_GPS_FILTER: GPSFilterConfig = {
  ...DEFAULT_GPS_FILTER,
  maxAccuracyMeters: 50,
  maxStartAccuracyMeters: 35,
  // 140 km/h ≈ 38.9 m/s. The jump guard must stay above speed × window or it rejects real riding.
  maxSpeedMetersPerSecond: 140 / KMH,
  maxJumpWindowSeconds: 10,
  maxJumpMeters: 450,
};

export const ACTIVITY_TYPES: Record<ActivityTypeId, ActivityTypeConfig> = {
  running: {
    id: 'running',
    label: 'Run',
    noun: 'run',
    icon: 'run',
    tagline: 'Pace, splits and distance',
    primaryMetric: 'pace',
    autoPause: null,
    gpsFilter: DEFAULT_GPS_FILTER,
    location: { accuracy: Location.Accuracy.High, distanceIntervalMeters: 1, timeIntervalMs: 2000, activityType: Location.ActivityType.Fitness },
    mapZoom: { slowDelta: 0.004, fastDelta: 0.004, slowSpeedMps: 2, fastSpeedMps: 6 },
    speedColoredRoute: false,
    glanceableDefault: false,
    disclaimer: null,
    safety: { helmetCheck: false },
    showCalories: false,
  },
  ride: {
    id: 'ride',
    label: 'Ride',
    noun: 'ride',
    icon: 'ride',
    tagline: 'Scooter, bike or motorcycle · speed and stops',
    primaryMetric: 'speed',
    autoPause: { stopSpeedMps: 1, stopAfterSeconds: 8, resumeSpeedMps: 1.5 },
    gpsFilter: RIDE_GPS_FILTER,
    location: { accuracy: Location.Accuracy.BestForNavigation, distanceIntervalMeters: 5, timeIntervalMs: 1000, activityType: Location.ActivityType.OtherNavigation },
    mapZoom: { slowDelta: 0.004, fastDelta: 0.02, slowSpeedMps: 3, fastSpeedMps: 25 },
    speedColoredRoute: true,
    glanceableDefault: true,
    disclaimer: 'Never use your phone while riding. Mount it, start the ride before you move off, and stop in a safe place to look at it.',
    safety: { helmetCheck: true },
    showCalories: false,
  },
};

export const ACTIVITY_TYPE_LIST: ActivityTypeConfig[] = [ACTIVITY_TYPES.running, ACTIVITY_TYPES.ride];

/** Unknown or legacy values (including `null` from old rows) fall back to running. */
export function getActivityType(id: string | null | undefined): ActivityTypeConfig {
  return id != null && id in ACTIVITY_TYPES ? ACTIVITY_TYPES[id as ActivityTypeId] : ACTIVITY_TYPES.running;
}
