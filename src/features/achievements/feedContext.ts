import { Achievement } from './timeline';
import { PromptContext } from './prompts';
import { computeStreak } from '../activities/utils/streak';
import { getWeekDates } from '../activities/utils/week';
import { toLocalDateString } from '../../database/utils/databaseUtils';

const RECORD_KINDS = new Set(['fastest_10k', 'fastest_5k', 'fastest_1k', 'top_speed', 'longest', 'elevation']);

type FeedActivity = { id: string; startedAt: number };

/**
 * Per-activity facts for the friendly line under each card: the streak as it stood on that day (not today's),
 * whether it earned a record, and whether it was the first activity of its week (Monday-first).
 */
export function buildFeedContexts(activities: FeedActivity[], achievements: Record<string, Achievement[]>, allDates?: string[]): { id: string; context: PromptContext }[] {
  const dates = activities.map((a) => toLocalDateString(a.startedAt));
  // A paged or filtered feed only holds some activities; every active day (when known) keeps streaks and weeks right.
  const pool = allDates ?? dates;
  return activities.map((activity, index) => {
    const date = dates[index];
    const upToDate = pool.filter((d) => d <= date);
    const week = new Set(getWeekDates(new Date(activity.startedAt), 1));
    const earlierThisWeek = allDates
      ? allDates.some((d) => d < date && week.has(d))
      : activities.some((other, i) => other.startedAt < activity.startedAt && week.has(dates[i]));
    return {
      id: activity.id,
      context: {
        streak: computeStreak(upToDate, date),
        earnedRecord: (achievements[activity.id] ?? []).some((a) => RECORD_KINDS.has(a.kind)),
        isFirstThisWeek: !earlierThisWeek,
      },
    };
  });
}

/** "Today", "Yesterday at 7:42 AM" or "Mon, Jun 1 at 7:42 AM" for the card header. */
export function relativeWhen(timestamp: number, now: Date = new Date()): string {
  const date = new Date(timestamp);
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const dayDiff = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) / 86_400_000);
  if (dayDiff === 0) return `Today at ${time}`;
  if (dayDiff === 1) return `Yesterday at ${time}`;
  if (dayDiff > 1 && dayDiff < 7) return `${date.toLocaleDateString(undefined, { weekday: 'long' })} at ${time}`;
  return `${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} at ${time}`;
}
