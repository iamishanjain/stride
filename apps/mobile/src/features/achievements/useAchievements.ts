import React from 'react';
import { Achievement } from './timeline';
import { getAchievementsByActivity } from '../../database/repositories/ActivityRepository';
import { useRefreshKey } from '../activities/state/dataVersion';

/** Achievements for every activity, refreshed whenever a new activity has just been saved. */
export function useAchievements(): Record<string, Achievement[]> {
  const refreshKey = useRefreshKey();
  const [achievements, setAchievements] = React.useState<Record<string, Achievement[]>>({});
  React.useEffect(() => {
    let active = true;
    // Saving rebuilds achievements right after the save, so give that a moment before reading.
    const timer = setTimeout(() => {
      void getAchievementsByActivity().then((next) => { if (active) setAchievements(next); }).catch(() => undefined);
    }, refreshKey.startsWith('idle') ? 0 : 400);
    return () => { active = false; clearTimeout(timer); };
  }, [refreshKey]);
  return achievements;
}
