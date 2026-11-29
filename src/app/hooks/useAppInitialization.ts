import React from 'react';
import { createActivity, getActivityById, recoverInterruptedActivities, saveActivity, saveActivityMetadata } from '../../database/repositories/ActivityRepository';
import { useTracking } from '../../features/tracking/hooks/useTracking';
import { useTrackingTimer } from '../../features/tracking/hooks/useTrackingTimer';
import { storeToActivity, useTrackingStore } from '../../features/tracking/state/trackingStore';
import { pauseActivity, resumeActivity } from '../../database/repositories/PauseRepository';
import { toLocalDateString } from '../../database/utils/databaseUtils';

export function useAppInitialization() {
  useTracking();
  useTrackingTimer();
  const status = useTrackingStore((state) => state.status);
  const previousStatus = React.useRef(status);
  const distanceMeters = useTrackingStore((state) => state.distanceMeters);
  const elapsedSeconds = useTrackingStore((state) => state.elapsedSeconds);
  const complete = useTrackingStore((state) => state.complete);

  // Runs that were killed mid-recording are rebuilt from their saved GPS points on the next launch.
  React.useEffect(() => {
    void recoverInterruptedActivities({ excludeId: useTrackingStore.getState().activityId })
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

  React.useEffect(() => {
    const state = useTrackingStore.getState();
    if (status === 'recording' && state.activityId && state.startedAt) {
      void getActivityById(state.activityId)
        .then(async (activity) => {
          if (!activity) {
            await createActivity({
              id: state.activityId!,
              startedAt: state.startedAt!,
              sportType: state.sportType,
              distanceMeters,
              elapsedSeconds,
              timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
              localDate: toLocalDateString(state.startedAt!),
            });
            return;
          }
          await saveActivityMetadata({
            id: state.activityId!,
            startedAt: state.startedAt!,
            sportType: state.sportType,
            distanceMeters,
            elapsedSeconds,
            status,
          });
        })
        .catch((error: unknown) => useTrackingStore.getState().setError(error instanceof Error ? error.message : 'Unable to initialize local run storage.'));
    }
  }, [status, distanceMeters, elapsedSeconds]);

  React.useEffect(() => {
    if (status !== 'finishing') return;
    const activity = storeToActivity(useTrackingStore.getState());
    if (!activity) return;
    void saveActivity({ ...activity, status: 'finished' }, activity.endedAt)
      .then(() => complete())
      .catch((error: unknown) => useTrackingStore.getState().setError(error instanceof Error ? error.message : 'Unable to save this run.'));
  }, [status, complete]);
}
