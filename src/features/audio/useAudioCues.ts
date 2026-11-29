import React from 'react';
import { Platform } from 'react-native';
import { useTrackingStore } from '../tracking/state/trackingStore';
import { useSettingsStore } from '../settings/settingsStore';
import { getActivityType } from '../tracking/config/activityTypes';
import { buildCue, completedSplit } from './audioCues';

/** Speaks each kilometre or mile while recording, if switched on in Settings. Silent on web. */
export function useAudioCues(): void {
  const enabled = useSettingsStore((state) => state.audioCues);
  React.useEffect(() => {
    if (!enabled || Platform.OS === 'web') return;
    let lastSpoken = 0;
    let lastCueSeconds = 0;
    let cancelled = false;
    const unsubscribe = useTrackingStore.subscribe((state, previous) => {
      if (previous.status === 'idle' && state.status === 'recording') {
        lastSpoken = 0;
        lastCueSeconds = 0;
      }
      if (state.status !== 'recording' || state.distanceMeters === previous.distanceMeters) return;
      const sys = useSettingsStore.getState().units;
      const split = completedSplit(state.distanceMeters, lastSpoken, sys);
      if (split == null) return;
      const type = getActivityType(state.sportType);
      // Rides are judged by moving time (red lights do not slow the cue); runs by active time.
      const clock = type.primaryMetric === 'speed' ? state.movingSeconds : state.elapsedSeconds;
      const splitSeconds = (clock - lastCueSeconds) / Math.max(1, split - lastSpoken);
      lastSpoken = split;
      lastCueSeconds = clock;
      void import('expo-speech').then((Speech) => { if (!cancelled) Speech.speak(buildCue({ split, splitSeconds, sys, primaryMetric: type.primaryMetric })); }).catch(() => undefined);
    });
    return () => { cancelled = true; unsubscribe(); };
  }, [enabled]);
}
