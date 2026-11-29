import { toLocalDateString } from '../../../database/utils/databaseUtils';

/** `YYYY-MM-DD` of the calendar day before `date` (calendar arithmetic, safe across DST). */
export function previousLocalDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return toLocalDateString(new Date(year, month - 1, day - 1).getTime());
}

/**
 * Consecutive days with at least one activity. A streak is still alive if you have not trained *yet*
 * today, so it ends at today or, failing that, yesterday.
 */
export function computeStreak(activeDates: Iterable<string>, today: string): number {
  const days = new Set(activeDates);
  let cursor = days.has(today) ? today : previousLocalDate(today);
  let streak = 0;
  while (days.has(cursor)) {
    streak += 1;
    cursor = previousLocalDate(cursor);
  }
  return streak;
}
