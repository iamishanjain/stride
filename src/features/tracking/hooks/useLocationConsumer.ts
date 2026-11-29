import React from 'react';
import { AppState } from 'react-native';
import { useTrackingStore } from '../state/trackingStore';
import { refreshLocationStatus } from '../services/LocationAccess';

/** Call from any screen that shows a live map: GPS is only watched while at least one such screen is mounted. */
export function useLocationConsumer(): void {
  const add = useTrackingStore((state) => state.addLocationConsumer);
  const remove = useTrackingStore((state) => state.removeLocationConsumer);
  React.useEffect(() => {
    add();
    return remove;
  }, [add, remove]);
}

/** Keeps the store in sync with the OS: on launch, and when the user comes back from Settings. */
export function useLocationStatusSync(): void {
  React.useEffect(() => {
    void refreshLocationStatus();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshLocationStatus();
    });
    return () => subscription.remove();
  }, []);
}
