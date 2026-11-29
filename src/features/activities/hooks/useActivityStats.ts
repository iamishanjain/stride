import React from 'react';
import { ActivityTotals, getActiveLocalDates, getActivitiesForLocalDates, getActivityTotalsByType } from '../../../database/repositories/ActivityRepository';
import { useRefreshKey } from '../state/dataVersion';
import { sumDistanceByLocalDate } from '../utils/week';
import { computeStreak } from '../utils/streak';
import { toLocalDateString } from '../../../database/utils/databaseUtils';
import { ActivityTypeId } from '../../tracking/types/tracking.types';

const EMPTY_TOTALS: ActivityTotals = { count: 0, distanceMeters: 0, elapsedSeconds: 0, longestDistanceMeters: 0 };


/** Totals are kept per type: runs are judged by pace and rides by speed, so they are never blended. */
export function useActivityTotals(): Record<ActivityTypeId, ActivityTotals> {
  const refreshKey = useRefreshKey();
  const [totals, setTotals] = React.useState<Record<ActivityTypeId, ActivityTotals>>({ running: EMPTY_TOTALS, ride: EMPTY_TOTALS });
  React.useEffect(() => {
    let active = true;
    void getActivityTotalsByType().then((next) => { if (active) setTotals(next); }).catch(() => undefined);
    return () => { active = false; };
  }, [refreshKey]);
  return totals;
}

/** Distance per local date for exactly the given week, straight from the database. */
export function useWeekDistances(weekDates: string[]): Record<ActivityTypeId, Record<string, number>> {
  const refreshKey = useRefreshKey();
  const [distances, setDistances] = React.useState<Record<ActivityTypeId, Record<string, number>>>({ running: {}, ride: {} });
  const first = weekDates[0];
  const last = weekDates[weekDates.length - 1];
  React.useEffect(() => {
    let active = true;
    void getActivitiesForLocalDates(first, last)
      .then((rows) => { if (active) setDistances({ running: sumDistanceByLocalDate(rows, 'running'), ride: sumDistanceByLocalDate(rows, 'ride') }); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [first, last, refreshKey]);
  return distances;
}

/** Current activity streak in days. */
export function useStreak(): number {
  const refreshKey = useRefreshKey();
  const [streak, setStreak] = React.useState(0);
  React.useEffect(() => {
    let active = true;
    void getActiveLocalDates()
      .then((dates) => { if (active) setStreak(computeStreak(dates, toLocalDateString(new Date().getTime()))); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [refreshKey]);
  return streak;
}

/** Every local date with an activity, for streaks and "first this week" no matter which page of the feed is loaded. */
export function useActiveDates(): string[] {
  const refreshKey = useRefreshKey();
  const [dates, setDates] = React.useState<string[]>([]);
  React.useEffect(() => {
    let active = true;
    void getActiveLocalDates().then((next) => { if (active) setDates(next); }).catch(() => undefined);
    return () => { active = false; };
  }, [refreshKey]);
  return dates;
}
