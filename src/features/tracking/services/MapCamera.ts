import { ActivityTypeConfig } from '../config/activityTypes';
import { haversineDistanceMeters } from './DistanceCalculator';

/** A last-known fix older or less accurate than this is only good enough for a rough first view. */
export const LAST_KNOWN_MAX_AGE_MS = 5 * 60 * 1000;
export const LAST_KNOWN_MAX_ACCURACY_M = 200;
/** Camera is not moved for changes smaller than this, so GPS noise never makes the map shimmer. */
export const MIN_CAMERA_MOVE_M = 2;
export const MIN_CAMERA_ZOOM_CHANGE = 0.0008;
/** Speed below which a heading is noise, so no direction cone is shown. */
export const MIN_HEADING_SPEED_MPS = 1;
export const ACCURACY_RADIUS_MIN_M = 5;
export const ACCURACY_RADIUS_MAX_M = 250;
/** Zoom for a first, approximate view from a cached position (city level). */
export const APPROXIMATE_DELTA = 0.05;

type Fix = { latitude: number; longitude: number; timestamp: number; accuracy?: number | null };

/** Whether a last-known fix is fresh and accurate enough to treat as "where you are". */
export function isUsableLastKnown(fix: Fix | null | undefined, now: number): boolean {
  if (!fix) return false;
  if (!Number.isFinite(fix.latitude) || !Number.isFinite(fix.longitude)) return false;
  if (now - fix.timestamp > LAST_KNOWN_MAX_AGE_MS || fix.timestamp > now + 60_000) return false;
  return fix.accuracy == null || fix.accuracy <= LAST_KNOWN_MAX_ACCURACY_M;
}

/** Latitude span for the current speed: linear between the type's slow and fast settings, clamped outside. */
export function zoomDeltaForSpeed(speedMps: number | null | undefined, zoom: ActivityTypeConfig['mapZoom']): number {
  if (speedMps == null || !Number.isFinite(speedMps) || speedMps <= zoom.slowSpeedMps) return zoom.slowDelta;
  if (speedMps >= zoom.fastSpeedMps) return zoom.fastDelta;
  const t = (speedMps - zoom.slowSpeedMps) / (zoom.fastSpeedMps - zoom.slowSpeedMps);
  return zoom.slowDelta + (zoom.fastDelta - zoom.slowDelta) * t;
}

export type FollowState = 'locating' | 'following' | 'free';
export type FollowEvent = 'fix' | 'user-moved' | 'recenter';

/**
 * Follow-mode state machine. The map follows you once the first fix arrives; touching the map frees it
 * (and shows the recenter button); recenter follows again. A new fix never takes control back from the user.
 */
export function nextFollowState(state: FollowState, event: FollowEvent): FollowState {
  if (event === 'recenter') return 'following';
  if (event === 'user-moved') return 'free';
  return state === 'locating' ? 'following' : state;
}

/** Only animate the camera when it would visibly move. */
export function shouldMoveCamera(
  previous: { latitude: number; longitude: number; delta: number } | null,
  next: { latitude: number; longitude: number; delta: number },
): boolean {
  if (!previous) return true;
  return haversineDistanceMeters(previous, next) >= MIN_CAMERA_MOVE_M || Math.abs(previous.delta - next.delta) >= MIN_CAMERA_ZOOM_CHANGE;
}

/** Marker rotation in degrees, or null when standing still or the heading is invalid. */
export function markerRotation(heading: number | null | undefined, speedMps: number | null | undefined): number | null {
  if (heading == null || !Number.isFinite(heading) || heading < 0 || heading > 360) return null;
  if (speedMps == null || !Number.isFinite(speedMps) || speedMps < MIN_HEADING_SPEED_MPS) return null;
  return heading;
}

/** Accuracy circle radius in metres, clamped so it is always visible but never swallows the map. */
export function accuracyRadius(accuracy: number | null | undefined): number {
  if (accuracy == null || !Number.isFinite(accuracy)) return ACCURACY_RADIUS_MIN_M;
  return Math.min(ACCURACY_RADIUS_MAX_M, Math.max(ACCURACY_RADIUS_MIN_M, accuracy));
}

export type LocationStatus = 'checking' | 'undetermined' | 'denied' | 'blocked' | 'services-off' | 'granted';

/** Maps the OS permission answer and the "location services" switch onto what the UI should explain. */
export function deriveLocationStatus(permission: { granted: boolean; canAskAgain: boolean; undetermined: boolean }, servicesEnabled: boolean): LocationStatus {
  if (permission.granted) return servicesEnabled ? 'granted' : 'services-off';
  if (permission.undetermined) return 'undetermined';
  return permission.canAskAgain ? 'denied' : 'blocked';
}
