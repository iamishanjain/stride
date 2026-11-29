import React from 'react';
import { backfillDerivedData, createActivity, getActivityById, recoverInterruptedActivities, saveActivity, saveActivityMetadata } from '../../database/repositories/ActivityRepository';
import { useTracking } from '../../features/tracking/hooks/useTracking';
import { useTrackingTimer } from '../../features/tracking/hooks/useTrackingTimer';
import { storeToActivity, useTrackingStore } from '../../features/tracking/state/trackingStore';
import { pauseActivity, resumeActivity } from '../../database/repositories/PauseRepository';
import { useAudioCues } from '../../features/audio/useAudioCues';
import { useLocationStatusSync } from '../../features/tracking/hooks/useLocationConsumer';
import { toLocalDateString } from '../../database/utils/databaseUtils';

/** How often the in-progress activity row is refreshed. Points are saved individually, so nothing is lost between writes. */
const METADATA_WRITE_INTERVAL_MS = 10_000;

export function useAppInitialization() {
  useLocationStatusSync();
  useAudioCues();
  useTracking();
  useTrackingTimer();
  const status = useTrackingStore((state) => state.status);
  const previousStatus = React.useRef(status);
  const complete = useTrackingStore((state) => state.complete);

  // Runs that were killed mid-recording are rebuilt from their saved GPS points on the next launch.
  React.useEffect(() => {
    void recoverInterruptedActivities({ excludeId: useTrackingStore.getState().activityId })
      // Old activities get their records and route previews filled in quietly in the background.
      .then(() => backfillDerivedData({ yieldMs: 25 }))
      .catch((error: unknown) => console.warn('Unable to recover interrupted runs', error));
  }, []);

  React.useEffect(() => {
    const state = useTrackingStore.getState();
    if (!state.activityId) return;
    if (previousStatus.current === 'recording' && status === 'paused') {
      void pauseActivity(state.activityId).catch((error: unknown) =>
        useTrackingStore.getState().setError(error instanceof Error ? error.message : 'Unable to save pause interval.'));
    }
    if (previousStatus.current === 'paused' && status === 'recording') {
      void resumeActivity(state.activityId).catch((error: unknown) =>
        useTrackingStore.getState().setError(error instanceof Error ? error.message : 'Unable to save resume interval.'));
    }
    previousStatus.current = status;
  }, [status]);

  // The in-progress activity row is written when recording starts, then every METADATA_WRITE_INTERVAL_MS. This is a
  // store subscription, not a React selector: selecting the distance and time here re-rendered the whole app
  // (every screen under AppContent) once a second while recording, which is what made taps feel late.
  React.useEffect(() => {
    let lastWrite = 0;
    const write = (state: ReturnType<typeof useTrackingStore.getState>) => {
      if (!state.activityId || !state.startedAt) return;
      const id = state.activityId;
      const startedAt = state.startedAt;
      void getActivityById(id)
        .then(async (activity) => {
          if (!activity) {
            await createActivity({
              id,
              startedAt,
              sportType: state.sportType,
              distanceMeters: state.distanceMeters,
              elapsedSeconds: state.elapsedSeconds,
              timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
              localDate: toLocalDateString(startedAt),
            });
            return;
          }
          await saveActivityMetadata({ id, startedAt, sportType: state.sportType, distanceMeters: state.distanceMeters, elapsedSeconds: state.elapsedSeconds, status: 'recording' });
        })
        .catch((error: unknown) => useTrackingStore.getState().setError(error instanceof Error ? error.message : 'Unable to initialize local run storage.'));
    };
    return useTrackingStore.subscribe((state, previous) => {
      if (state.status !== 'recording') return;
      const resumed = previous.status !== 'recording';
      const now = Date.now();
      if (!resumed && now - lastWrite < METADATA_WRITE_INTERVAL_MS) return;
      lastWrite = now;
      write(state);
    });
  }, []);

  React.useEffect(() => {
    if (status !== 'finishing') return;
    const activity = storeToActivity(useTrackingStore.getState());
    if (!activity) return;
    void saveActivity({ ...activity, status: 'finished' }, activity.endedAt)
      .then(() => complete())
      .catch((error: unknown) => useTrackingStore.getState().setError(error instanceof Error ? error.message : 'Unable to save this run.'));
  }, [status, complete]);
}
