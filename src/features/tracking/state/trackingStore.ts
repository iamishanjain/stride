import { create } from 'zustand';
import { Activity, ActivityTypeId, GPSPoint, TrackingStatus } from '../types/tracking.types';
import { windowSpeedMps } from '../services/ActivityAnalytics';
import type { LocationStatus } from '../services/MapCamera';

export function computeActiveSeconds(
  state: { startedAt: number | null; pausedAt: number | null; pausedDurationSeconds: number },
  now: number,
): number {
  if (state.startedAt == null) return 0;
  const openPause = state.pausedAt != null ? (now - state.pausedAt) / 1000 : 0;
  return Math.max(0, (now - state.startedAt) / 1000 - state.pausedDurationSeconds - openPause);
}

/** Moving time = active time minus time spent stopped at lights (an open stop counts up to `now`). */
export function computeMovingSeconds(
  state: { startedAt: number | null; pausedAt: number | null; pausedDurationSeconds: number; autoPausedSeconds: number; autoPausedSince: number | null },
  now: number,
): number {
  const openStop = state.autoPausedSince != null ? Math.max(0, now - state.autoPausedSince) / 1000 : 0;
  return Math.max(0, computeActiveSeconds(state, now) - state.autoPausedSeconds - openStop);
}

export type AutoPauseSnapshot = { stopped: boolean; since: number | null; closedSeconds: number; stopCount: number };

type TrackingStore = {
  sportType: ActivityTypeId;
  /** What the OS says about location access; drives the permission explainers on every map. */
  locationStatus: LocationStatus;
  /** Number of mounted screens that need a live position (maps). GPS is only watched while this is above zero or recording. */
  locationConsumers: number;
  setLocationStatus: (status: LocationStatus) => void;
  addLocationConsumer: () => void;
  removeLocationConsumer: () => void;
  autoPaused: boolean;
  /** Start of the current stop (retroactive), null when moving. */
  autoPausedSince: number | null;
  /** Seconds of completed stops. */
  autoPausedSeconds: number;
  stopCount: number;
  maxSpeedMps: number;
  currentSpeedMps: number | null;
  movingSeconds: number;
  status: TrackingStatus;
  activityId: string | null;
  startedAt: number | null;
  endedAt: number | null;
  pausedAt: number | null;
  pausedDurationSeconds: number;
  points: GPSPoint[];
  distanceMeters: number;
  elapsedSeconds: number;
  accuracy: number | null;
  currentLocation: GPSPoint | null;
  lastError: string | null;
  setSportType: (sportType: ActivityTypeId) => void;
  setAutoPause: (snapshot: AutoPauseSnapshot) => void;
  setTimes: (elapsedSeconds: number, movingSeconds: number) => void;
  start: () => void;
  pause: () => void;
  resume: () => void;
  finish: () => void;
  complete: () => void;
  addPoint: (point: GPSPoint, distanceMeters: number) => void;
  setCurrentLocation: (point: GPSPoint, speedMps?: number | null) => void;
  setError: (message: string | null) => void;
  reset: () => void;
};

const initialState = {
  autoPaused: false,
  autoPausedSince: null as number | null,
  autoPausedSeconds: 0,
  stopCount: 0,
  maxSpeedMps: 0,
  currentSpeedMps: null as number | null,
  movingSeconds: 0,
  status: 'idle' as TrackingStatus,
  activityId: null,
  startedAt: null,
  endedAt: null,
  pausedAt: null,
  pausedDurationSeconds: 0,
  points: [],
  distanceMeters: 0,
  elapsedSeconds: 0,
  accuracy: null,
  currentLocation: null,
  lastError: null,
};

export const useTrackingStore = create<TrackingStore>((set) => ({
  ...initialState,
  sportType: 'running',
  locationStatus: 'checking',
  locationConsumers: 0,
  setLocationStatus: (locationStatus) => set({ locationStatus }),
  addLocationConsumer: () => set((state) => ({ locationConsumers: state.locationConsumers + 1 })),
  removeLocationConsumer: () => set((state) => ({ locationConsumers: Math.max(0, state.locationConsumers - 1) })),
  setSportType: (sportType) => set((state) => (state.status === 'idle' ? { sportType } : state)),
  setAutoPause: ({ stopped, since, closedSeconds, stopCount }) =>
    set({ autoPaused: stopped, autoPausedSince: since, autoPausedSeconds: closedSeconds, stopCount }),
  setTimes: (elapsedSeconds, movingSeconds) => set({ elapsedSeconds, movingSeconds }),
  start: () =>
    set((state) => state.status === 'idle'
      ? {
          status: 'recording',
          activityId: `${Date.now()}`,
          startedAt: Date.now(),
          endedAt: null,
          pausedAt: null,
          pausedDurationSeconds: 0,
          points: [],
          distanceMeters: 0,
          elapsedSeconds: 0,
          movingSeconds: 0,
          autoPaused: false,
          autoPausedSince: null,
          autoPausedSeconds: 0,
          stopCount: 0,
          maxSpeedMps: 0,
          currentSpeedMps: null,
          lastError: null,
        }
      : state),
  pause: () => set((state) => (state.status === 'recording' ? { status: 'paused', pausedAt: Date.now() } : state)),
  resume: () =>
    set((state) => {
      if (state.status !== 'paused' || state.pausedAt == null) return state;
      return {
        status: 'recording',
        pausedDurationSeconds: state.pausedDurationSeconds + (Date.now() - state.pausedAt) / 1000,
        pausedAt: null,
      };
    }),
  finish: () =>
    set((state) => {
      if (state.status !== 'recording' && state.status !== 'paused') return state;
      const now = Date.now();
      // Freeze the final duration here: the 1 s display timer may be up to a second stale.
      return {
        status: 'finishing',
        endedAt: now,
        elapsedSeconds: computeActiveSeconds(state, now),
        movingSeconds: computeMovingSeconds(state, now),
        // An open stop ends with the activity.
        autoPausedSeconds: state.autoPausedSeconds + (state.autoPausedSince != null ? Math.max(0, now - state.autoPausedSince) / 1000 : 0),
        autoPausedSince: null,
        autoPaused: false,
        pausedDurationSeconds: state.pausedDurationSeconds + (state.pausedAt != null ? (now - state.pausedAt) / 1000 : 0),
        pausedAt: null,
      };
    }),
  complete: () => set((state) => (state.status === 'finishing' ? { status: 'finished' } : state)),
  addPoint: (point, distanceMeters) =>
    set((state) => {
      if (state.status !== 'recording') return state;
      const points = [...state.points, point];
      return {
        points,
        distanceMeters: state.distanceMeters + distanceMeters,
        accuracy: point.accuracy ?? null,
        maxSpeedMps: Math.max(state.maxSpeedMps, windowSpeedMps(points, points.length - 1) ?? 0),
      };
    }),
  setCurrentLocation: (currentLocation, speedMps) =>
    set({ currentLocation, accuracy: currentLocation.accuracy ?? null, currentSpeedMps: speedMps ?? null }),
  setError: (lastError) => set({ lastError }),
  reset: () => set((state) => ({ ...initialState, sportType: state.sportType })),
}));

export function storeToActivity(state: TrackingStore): Activity | null {
  if (!state.activityId || state.startedAt == null) return null;
  return {
    id: state.activityId,
    sportType: state.sportType,
    movingSeconds: state.movingSeconds,
    stoppedSeconds: Math.max(0, state.elapsedSeconds - state.movingSeconds),
    stopCount: state.stopCount,
    maxSpeedMps: state.maxSpeedMps,
    startedAt: state.startedAt,
    endedAt: state.endedAt ?? undefined,
    distanceMeters: state.distanceMeters,
    elapsedSeconds: state.elapsedSeconds,
    status: state.status,
    points: state.points,
  };
}
