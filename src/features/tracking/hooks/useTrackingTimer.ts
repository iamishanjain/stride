import React from 'react';
import { computeActiveSeconds, computeMovingSeconds, useTrackingStore } from '../state/trackingStore';

export function useTrackingTimer() {
  const status = useTrackingStore((state) => state.status);
  const setTimes = useTrackingStore((state) => state.setTimes);

  React.useEffect(() => {
    if (status !== 'recording' && status !== 'paused') return;
    const tick = () => {
      const state = useTrackingStore.getState();
      if (state.startedAt == null) return;
      const now = Date.now();
      setTimes(computeActiveSeconds(state, now), computeMovingSeconds(state, now));
    };
    // Recompute immediately so returning from the background does not show stale time for up to 1 s.
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [status, setTimes]);
}
