import React from 'react';
import { Activity } from '../../tracking/types/tracking.types';
import { getActivityFeedService } from '../services/ActivityFeedService';
import { FeedFilters } from '../types/feedQuery';
import { useRefreshKey } from '../state/dataVersion';

export const FEED_PAGE_SIZE = 30;
const SEARCH_DEBOUNCE_MS = 250;

/**
 * The feed, driven by the data layer: the filters go out as a query, pages come back. Changing a filter starts again
 * from page one (typing is debounced); scrolling to the end loads the next page; a delete, save or pull-to-refresh
 * reloads. Stale responses from an earlier query are ignored.
 */
export function useActivityFeed(filters: FeedFilters, excludeIds: string[] = []) {
  const refreshKey = useRefreshKey();
  const [items, setItems] = React.useState<Activity[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [months, setMonths] = React.useState<string[]>([]);
  const [reloads, setReloads] = React.useState(0);
  const requestId = React.useRef(0);
  const { query, type, month, distance } = filters;

  React.useEffect(() => {
    const id = ++requestId.current;
    // Typing waits a beat; chip taps are immediate (an empty search does not wait).
    const timer = setTimeout(() => {
      void getActivityFeedService().query({ query, type, month, distance, limit: FEED_PAGE_SIZE, offset: 0 })
        .then((page) => {
          if (id !== requestId.current) return;
          setItems(page.items);
          setTotal(page.total);
        })
        .catch(() => undefined)
        .finally(() => { if (id === requestId.current) setLoading(false); });
    }, query.trim() ? SEARCH_DEBOUNCE_MS : 0);
    return () => clearTimeout(timer);
  }, [query, type, month, distance, refreshKey, reloads]);

  React.useEffect(() => {
    let active = true;
    void getActivityFeedService().months().then((list) => { if (active) setMonths(list); }).catch(() => undefined);
    return () => { active = false; };
  }, [refreshKey]);

  const loadMore = React.useCallback(() => {
    if (loading || loadingMore || items.length >= total) return;
    const id = requestId.current;
    setLoadingMore(true);
    void getActivityFeedService().query({ query, type, month, distance, limit: FEED_PAGE_SIZE, offset: items.length })
      .then((page) => {
        if (id !== requestId.current) return;
        setItems((current) => [...current, ...page.items.filter((a) => !current.some((c) => c.id === a.id))]);
        setTotal(page.total);
      })
      .catch(() => undefined)
      .finally(() => setLoadingMore(false));
  }, [loading, loadingMore, items.length, total, query, type, month, distance]);

  const visible = React.useMemo(() => (excludeIds.length ? items.filter((a) => !excludeIds.includes(a.id)) : items), [items, excludeIds]);
  return { items: visible, total: Math.max(0, total - (items.length - visible.length)), loading, loadingMore, hasMore: items.length < total, months, loadMore, refresh: () => setReloads((n) => n + 1) };
}
