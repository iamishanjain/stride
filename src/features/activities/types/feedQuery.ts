import { ActivityTypeId } from '../../tracking/types/tracking.types';

export type DistanceBand = 'any' | 'short' | 'medium' | 'long';
export type FeedFilters = { query: string; type: 'all' | ActivityTypeId; month: string | null; distance: DistanceBand };
export const NO_FILTERS: FeedFilters = { query: '', type: 'all', month: null, distance: 'any' };

/** Under 5 km, 5 to 10 km, over 10 km (always kilometres: the bands are a rough size, not a unit). Half-open: [min, max). */
export const DISTANCE_BANDS: Record<Exclude<DistanceBand, 'any'>, { min: number; max: number; label: string }> = {
  short: { min: 0, max: 5000, label: 'Under 5 km' },
  medium: { min: 5000, max: 10_000, label: '5–10 km' },
  long: { min: 10_000, max: Infinity, label: 'Over 10 km' },
};

export const isFiltering = (f: FeedFilters) => f.query.trim() !== '' || f.type !== 'all' || f.month != null || f.distance !== 'any';

/** What the UI asks the data layer for: filters plus a page. `localDate` and `ids` are exact lookups (calendar, records). */
export type FeedQuery = FeedFilters & { limit: number; offset: number; localDate?: string | null; ids?: string[] };
export type FeedPage<T> = { items: T[]; /** Matches across all pages, for "12 activities". */ total: number };
