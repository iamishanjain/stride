import React from 'react';
import type MapView from 'react-native-maps';
import { GPSPoint } from '../types/tracking.types';
import { ActivityTypeConfig } from '../config/activityTypes';
import {
  APPROXIMATE_DELTA,
  FollowEvent,
  FollowState,
  markerRotation,
  nextFollowState,
  shouldMoveCamera,
  zoomDeltaForSpeed,
} from '../services/MapCamera';

type Args = {
  map: React.RefObject<MapView | null>;
  enabled: boolean;
  location: GPSPoint | null;
  speedMps: number | null;
  zoom: ActivityTypeConfig['mapZoom'];
};

/**
 * Drives the camera of a live map: opens on the user, follows them as they move, stops following when they
 * touch the map, and flies back on recenter. All decisions come from the pure helpers in `MapCamera.ts`.
 */
export function useLiveCamera({ map, enabled, location, speedMps, zoom }: Args) {
  const [followState, setFollow] = React.useState<FollowState>('locating');
  // The first fix flips 'locating' to 'following' without an extra render.
  const follow: FollowState = location && followState === 'locating' ? nextFollowState('locating', 'fix') : followState;
  const [headingUp, setHeadingUp] = React.useState(false);
  const lastCamera = React.useRef<{ latitude: number; longitude: number; delta: number } | null>(null);
  // Old cached positions only give a city-level first view; a fresh fix gets street level.
  // Cached positions (from the last session) carry no accuracy; real fixes always do.
  const approximate = location != null && location.accuracy == null;

  const send = React.useCallback((event: FollowEvent) => setFollow((state) => nextFollowState(state, event)), []);

  React.useEffect(() => {
    if (!enabled || !location || follow !== 'following') return;
    const delta = approximate ? APPROXIMATE_DELTA : zoomDeltaForSpeed(speedMps, zoom);
    const target = { latitude: location.latitude, longitude: location.longitude, delta };
    if (!shouldMoveCamera(lastCamera.current, target)) return;
    lastCamera.current = target;
    const heading = headingUp ? markerRotation(location.heading, speedMps) : null;
    if (heading != null) {
      map.current?.animateCamera({ center: { latitude: target.latitude, longitude: target.longitude }, heading }, { duration: 700 });
    } else {
      map.current?.animateToRegion({ latitude: target.latitude, longitude: target.longitude, latitudeDelta: delta, longitudeDelta: delta }, 700);
    }
  }, [enabled, location, follow, approximate, speedMps, zoom, headingUp, map]);

  const recenter = React.useCallback(() => {
    lastCamera.current = null;
    send('recenter');
  }, [send]);

  const toggleHeading = React.useCallback(() => {
    setHeadingUp((value) => {
      // Leaving heading-up: put north back at the top.
      if (value) map.current?.animateCamera({ heading: 0 }, { duration: 400 });
      return !value;
    });
    lastCamera.current = null;
  }, [map]);

  return { follow, headingUp, approximate, recenter, toggleHeading, userMoved: () => send('user-moved') };
}

/** Eases a coordinate toward its latest value so the marker glides between fixes instead of jumping. */
export function useSmoothedCoordinate(target: { latitude: number; longitude: number } | null, durationMs = 700) {
  const [shown, setShown] = React.useState(target);
  const from = React.useRef(target);
  const shownRef = React.useRef(target);

  React.useEffect(() => {
    if (!target) {
      shownRef.current = null;
      return;
    }
    const start = shownRef.current ?? target;
    from.current = start;
    const begin = Date.now();
    const timer = setInterval(() => {
      const t = Math.min(1, (Date.now() - begin) / durationMs);
      const eased = 1 - (1 - t) * (1 - t);
      const next = {
        latitude: start.latitude + (target.latitude - start.latitude) * eased,
        longitude: start.longitude + (target.longitude - start.longitude) * eased,
      };
      shownRef.current = next;
      setShown(next);
      if (t >= 1) clearInterval(timer);
    }, 50);
    return () => clearInterval(timer);
  }, [target?.latitude, target?.longitude, durationMs]); // eslint-disable-line react-hooks/exhaustive-deps

  return target ? shown : null;
}
