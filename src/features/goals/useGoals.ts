import React from 'react';
import { getActivitiesForLocalDates } from '../../database/repositories/ActivityRepository';
import { useRefreshKey } from '../activities/state/dataVersion';
import { getWeekDates, sumDistanceByLocalDate } from '../activities/utils/week';
import { useSettingsStore } from '../settings/settingsStore';
import { ActivityTypeId } from '../tracking/types/tracking.types';
import { GoalProgress, WeekRow, weekProgress } from './progress';
import { heatmapRange } from './heatmap';


export type GoalEntry = { typeId: ActivityTypeId; label: string; progress: GoalProgress };

/** This week's progress for every type that has a goal. */
export function useGoalProgress(): GoalEntry[] {
  const refreshKey = useRefreshKey();
  const goals = useSettingsStore((state) => state.goals);
  const units = useSettingsStore((state) => state.units);
  const [rows, setRows] = React.useState<Record<ActivityTypeId, WeekRow[]>>({ running: [], ride: [] });
  React.useEffect(() => {
    let active = true;
    const dates = getWeekDates(new Date(), 1);
    void getActivitiesForLocalDates(dates[0], dates[6]).then((list) => {
      if (!active) return;
      const pick = (type: ActivityTypeId) => list.filter((a) => (a.sportType === 'ride' ? 'ride' : 'running') === type)
        .map((a) => ({ distanceMeters: a.distanceMeters, movingSeconds: a.movingSeconds, elapsedSeconds: a.elapsedSeconds }));
      setRows({ running: pick('running'), ride: pick('ride') });
    }).catch(() => undefined);
    return () => { active = false; };
  }, [refreshKey]);
  return (['running', 'ride'] as const).flatMap((typeId) => {
    const goal = goals[typeId];
    return goal ? [{ typeId, label: typeId === 'ride' ? 'Riding' : 'Running', progress: weekProgress(rows[typeId], goal, units) }] : [];
  });
}

/** Distance per local date for the heatmap's whole range. */
export function useHeatmapData(): Record<string, number> {
  const refreshKey = useRefreshKey();
  const [data, setData] = React.useState<Record<string, number>>({});
  React.useEffect(() => {
    let active = true;
    const { start, end } = heatmapRange(new Date());
    void getActivitiesForLocalDates(start, end).then((list) => { if (active) setData(sumDistanceByLocalDate(list)); }).catch(() => undefined);
    return () => { active = false; };
  }, [refreshKey]);
  return data;
}
