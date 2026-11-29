import React from 'react';
import { Activity } from '../../tracking/types/tracking.types';
import { getRecentActivities } from '../../../database/repositories/ActivityRepository';
import { useTrackingStore } from '../../tracking/state/trackingStore';

/** Home only shows the newest few; the Feed pages through everything on its own. */
const RECENT_LIMIT = 20;

export function useActivities(refreshKey?: string) {
  const [activities, setActivities] = React.useState<Activity[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [reloads, setReloads] = React.useState(0);

  React.useEffect(() => {
    void getRecentActivities(RECENT_LIMIT)
      .then(setActivities)
      .catch((error: unknown) => useTrackingStore.getState().setError(error instanceof Error ? error.message : 'Unable to load previous runs.'))
      .finally(() => {
        setLoading(false);
        setRefreshing(false);
      });
  }, [refreshKey, reloads]);

  const refresh = React.useCallback(() => {
    setRefreshing(true);
    setReloads((count) => count + 1);
  }, []);

  return { activities, loading, refreshing, refresh };
}
