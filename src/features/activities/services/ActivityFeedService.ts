import { Activity } from '../../tracking/types/tracking.types';
import { listActivityMonths, queryActivities } from '../../../database/repositories/ActivityQuery';
import { FeedPage, FeedQuery } from '../types/feedQuery';

/**
 * Where feed data comes from. The UI only ever talks to this interface: filtering, search and paging happen behind it.
 * Today it is answered by SQL on the device; a server can implement the same two methods later (`setActivityFeedService`)
 * without any UI change.
 */
export interface ActivityFeedService {
  query(query: FeedQuery): Promise<FeedPage<Activity>>;
  months(): Promise<string[]>;
}

export const localActivityFeedService: ActivityFeedService = {
  query: (query) => queryActivities(query),
  months: () => listActivityMonths(),
};

let service: ActivityFeedService = localActivityFeedService;
export const getActivityFeedService = () => service;
export function setActivityFeedService(next: ActivityFeedService): void {
  service = next;
}
