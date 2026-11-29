import { toLocalDateString } from '../../../database/utils/databaseUtils';

export type WeekStart = 0 | 1; // 0 = Sunday, 1 = Monday

/** The seven local `YYYY-MM-DD` dates of the week containing `anchor`. DST-safe (calendar arithmetic, not +24h). */
export function getWeekDates(anchor: Date, weekStartsOn: WeekStart = 1): string[] {
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
  start.setDate(start.getDate() - ((start.getDay() - weekStartsOn + 7) % 7));
  return Array.from({ length: 7 }, (_, offset) => {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
    return toLocalDateString(day.getTime());
  });
}

type DatedActivity = { startedAt: number; localDate?: string | null; distanceMeters: number; sportType?: string | null };

/**
 * Total distance per local date, using the date recorded when the run started.
 * With `sportType`, only that type counts; legacy rows without one are runs.
 */
export function sumDistanceByLocalDate(activities: DatedActivity[], sportType?: string): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const activity of activities) {
    if (sportType && (activity.sportType ?? 'running') !== sportType) continue;
    const date = activity.localDate ?? toLocalDateString(activity.startedAt);
    totals[date] = (totals[date] ?? 0) + activity.distanceMeters;
  }
  return totals;
}
