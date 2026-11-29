import React from 'react';
import Storage from 'expo-sqlite/kv-store';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { getActivityType } from '../config/activityTypes';
import { ActivityTypeId } from '../types/tracking.types';

const KEEP_AWAKE_TAG = 'stride-recording';
const disclaimerKey = (id: ActivityTypeId) => `disclaimer-accepted:${id}`;

/** Keeps the screen on while a glanceable activity (a ride) is being recorded. */
export function useKeepAwakeWhileRecording(sportType: ActivityTypeId, recording: boolean): void {
  const wanted = recording && getActivityType(sportType).glanceableDefault;
  React.useEffect(() => {
    if (!wanted) return;
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
    return () => { void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined); };
  }, [wanted]);
}

/**
 * One-time safety notice per activity type. `requireAcknowledged` runs `proceed` immediately when the
 * type has no disclaimer or it was accepted before, otherwise shows the notice first.
 */
export function useDisclaimer(sportType: ActivityTypeId) {
  const message = getActivityType(sportType).disclaimer;
  const [pending, setPending] = React.useState<(() => void) | null>(null);

  const requireAcknowledged = React.useCallback((proceed: () => void) => {
    if (!message) return proceed();
    void Storage.getItemAsync(disclaimerKey(sportType))
      .catch(() => null)
      .then((accepted) => (accepted === '1' ? proceed() : setPending(() => proceed)));
  }, [message, sportType]);

  const accept = React.useCallback(() => {
    void Storage.setItemAsync(disclaimerKey(sportType), '1').catch(() => undefined);
    const proceed = pending;
    setPending(null);
    proceed?.();
  }, [pending, sportType]);

  return { message, visible: pending != null, requireAcknowledged, accept, cancel: () => setPending(null) };
}
