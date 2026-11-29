import { useEffect, useRef } from 'react';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import { useTrackingStore } from '../state/trackingStore';
import { GPSTrackFilter, toGPSPoint } from '../services/GPSProcessor';
import { AutoPauseDetector, AutoPauseEvent } from '../services/AutoPause';
import { haversineDistanceMeters } from '../services/DistanceCalculator';
import { getActivityType } from '../config/activityTypes';
import { GPSPoint } from '../types/tracking.types';
import { cacheLocation, readCachedLocation } from '../services/LocationAccess';
import { isUsableLastKnown } from '../services/MapCamera';
import { appendGPSPoint } from '../../../database/repositories/ActivityRepository';

/** Reported speed when the device gives a usable one, otherwise displacement over time. */
function estimateSpeedMps(raw: GPSPoint, previous: GPSPoint | null): number | null {
  if (typeof raw.speed === 'number' && Number.isFinite(raw.speed) && raw.speed >= 0) return raw.speed;
  if (!previous) return null;
  const seconds = (raw.timestamp - previous.timestamp) / 1000;
  return seconds > 0 ? haversineDistanceMeters(previous, raw) / seconds : null;
}

export function useTracking(): void {
  const subscription = useRef<Location.LocationSubscription | null>(null);
  const filter = useRef(new GPSTrackFilter());
  const detector = useRef<AutoPauseDetector | null>(null);
  const lastFix = useRef<GPSPoint | null>(null);
  const addPoint = useTrackingStore((state) => state.addPoint);
  const setCurrentLocation = useTrackingStore((state) => state.setCurrentLocation);
  const setError = useTrackingStore((state) => state.setError);
  // Only changes while idle, so a recording is never re-subscribed halfway through.
  const sportType = useTrackingStore((state) => state.sportType);
  const permission = useTrackingStore((state) => state.locationStatus);
  const consumers = useTrackingStore((state) => state.locationConsumers);
  const status = useTrackingStore((state) => state.status);
  const recording = status === 'recording' || status === 'paused' || status === 'finishing';
  // GPS is only watched while a map is on screen or an activity is being recorded.
  const shouldWatch = permission === 'granted' && (consumers > 0 || recording);

  useEffect(() => {
    if (!shouldWatch) return;
    let active = true;
    const type = getActivityType(sportType);

    const syncAutoPause = (event: AutoPauseEvent) => {
      const current = detector.current;
      if (!current) return;
      useTrackingStore.getState().setAutoPause({
        stopped: current.isStopped,
        since: current.stoppedSince,
        closedSeconds: current.closedStopSeconds,
        stopCount: current.stopCount,
      });
      if (event) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    };

    // Every start and every resume begins a new segment, so the distance travelled while
    // paused is never added to the run and the first fix after a pause is not compared
    // with the last fix before it.
    const unsubscribeStatus = useTrackingStore.subscribe((state, previous) => {
      if (previous.status === 'idle' && state.status === 'recording') {
        filter.current = new GPSTrackFilter(type.gpsFilter);
        detector.current = type.autoPause ? new AutoPauseDetector(type.autoPause) : null;
        lastFix.current = null;
      }
      if (previous.status !== 'recording' && state.status === 'recording') {
        filter.current.startSegment();
        detector.current?.clearLastFix();
        lastFix.current = null;
      }
      // A manual pause or the end of the run closes any open stop; a stop is never also a pause.
      if (previous.status === 'recording' && state.status !== 'recording' && detector.current) {
        detector.current.closeAt(Date.now());
        syncAutoPause(null);
      }
    });

    // Stationary devices stop reporting fixes, so silence has to be able to confirm a stop.
    const ticker = type.autoPause
      ? setInterval(() => {
          if (useTrackingStore.getState().status !== 'recording') return;
          const event = detector.current?.tick(Date.now()) ?? null;
          if (event) syncAutoPause(event);
        }, 1000)
      : null;

    void (async () => {
      // Show something useful immediately: a recent last-known fix, else the cached position from last time,
      // then the precise fix below replaces it.
      try {
        const lastKnown = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60 * 1000, requiredAccuracy: 200 });
        if (!active) return;
        if (lastKnown && isUsableLastKnown({ ...lastKnown.coords, timestamp: lastKnown.timestamp }, Date.now()) && !useTrackingStore.getState().currentLocation) {
          setCurrentLocation(toGPSPoint(lastKnown));
        } else if (!useTrackingStore.getState().currentLocation) {
          const cached = await readCachedLocation();
          if (active && cached && !useTrackingStore.getState().currentLocation) setCurrentLocation({ ...cached, accuracy: null });
        }
      } catch {
        // Not available on this platform: the precise fix below is enough.
      }
      try {
        const location = await Location.getCurrentPositionAsync({
          accuracy: type.location.accuracy,
          mayShowUserSettingsDialog: true,
        });
        if (!active) return;
        setCurrentLocation(toGPSPoint(location));
        cacheLocation({ latitude: location.coords.latitude, longitude: location.coords.longitude, timestamp: location.timestamp });
      } catch (error: unknown) {
        if (active) setError(error instanceof Error ? error.message : 'Unable to determine your location.');
      }

      const next = await Location.watchPositionAsync(
        {
          accuracy: type.location.accuracy,
          distanceInterval: type.location.distanceIntervalMeters,
          timeInterval: type.location.timeIntervalMs,
        },
        (location) => {
          if (!active) return;
          const raw = toGPSPoint(location);
          const state = useTrackingStore.getState();
          const recording = state.status === 'recording' && !!state.activityId;
          const usable = (raw.accuracy ?? 0) <= type.gpsFilter.maxAccuracyMeters;
          const speed = usable ? estimateSpeedMps(raw, lastFix.current) : null;
          setCurrentLocation(raw, speed);
          if (usable) cacheLocation({ latitude: raw.latitude, longitude: raw.longitude, timestamp: raw.timestamp });
          if (!recording) return;
          if (usable) {
            if (detector.current && speed != null) syncAutoPause(detector.current.observe(lastFix.current?.timestamp ?? raw.timestamp, raw.timestamp, speed));
            lastFix.current = raw;
          }
          const result = filter.current.process(raw);
          if (!result) return;
          addPoint(result.point, result.distanceMeters);
          void appendGPSPoint(state.activityId!, result.point).catch((error: unknown) =>
            setError(error instanceof Error ? `GPS point could not be saved: ${error.message}` : 'GPS point could not be saved.'),
          );
        },
      );
      // The effect may have been cleaned up while the subscription was being created.
      if (!active) {
        next.remove();
        return;
      }
      subscription.current = next;
    })().catch((error: unknown) => setError(error instanceof Error ? error.message : 'Unable to start GPS tracking.'));

    return () => {
      active = false;
      if (ticker) clearInterval(ticker);
      unsubscribeStatus();
      subscription.current?.remove();
      subscription.current = null;
    };
  }, [shouldWatch, sportType, addPoint, setError, setCurrentLocation]);
}
