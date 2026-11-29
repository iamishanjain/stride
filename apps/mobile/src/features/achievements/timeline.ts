import { ActivityTypeId } from '../tracking/types/tracking.types';
import { computeStreak } from '../activities/utils/streak';

export type AchievementKind =
  | 'fastest_10k' | 'fastest_5k' | 'fastest_1k' | 'top_speed' | 'longest' | 'elevation'
  | 'streak_3' | 'streak_7' | 'streak_30' | 'first';

export type Achievement = { kind: AchievementKind; value: number; previous: number | null };

export type AchievementInput = {
  id: string;
  sportType: ActivityTypeId;
  startedAt: number;
  localDate: string;
  distanceMeters: number;
  maxSpeedMps: number | null;
  elevationGainMeters: number;
  best1kSeconds: number | null;
  best5kSeconds: number | null;
  best10kSeconds: number | null;
};

type Rule = {
  kind: AchievementKind;
  better: 'lower' | 'higher';
  /** Below this a "record" is just noise (a 200 m "longest run"). */
  minValue: number;
  pick: (activity: AchievementInput) => number | null;
};

/**
 * Which records exist for which type. Runs are judged by pace windows, rides by speed: the two are never
 * compared with each other, and a type only gets the rules listed here.
 */
export const RULES: Record<ActivityTypeId, Rule[]> = {
  running: [
    { kind: 'fastest_10k', better: 'lower', minValue: 0, pick: (a) => a.best10kSeconds },
    { kind: 'fastest_5k', better: 'lower', minValue: 0, pick: (a) => a.best5kSeconds },
    { kind: 'fastest_1k', better: 'lower', minValue: 0, pick: (a) => a.best1kSeconds },
    { kind: 'longest', better: 'higher', minValue: 1000, pick: (a) => a.distanceMeters },
    { kind: 'elevation', better: 'higher', minValue: 10, pick: (a) => a.elevationGainMeters },
  ],
  ride: [
    { kind: 'top_speed', better: 'higher', minValue: 3, pick: (a) => a.maxSpeedMps },
    { kind: 'longest', better: 'higher', minValue: 1000, pick: (a) => a.distanceMeters },
    { kind: 'elevation', better: 'higher', minValue: 10, pick: (a) => a.elevationGainMeters },
  ],
};

export const STREAK_MILESTONES = [3, 7, 30] as const;
const EPSILON = 1e-6;

const beats = (value: number, previous: number, better: 'lower' | 'higher') =>
  better === 'lower' ? value < previous - EPSILON : value > previous + EPSILON;

/**
 * Achievements for every activity, computed from scratch in chronological order so the answer never depends
 * on the order things were saved or deleted in. A record must beat every EARLIER activity of the same type
 * (ties do not count), and needs at least one earlier value to beat: the first run only earns "first".
 */
export function buildAchievementTimeline(activities: AchievementInput[]): Map<string, Achievement[]> {
  const ordered = [...activities].sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id));
  const result = new Map<string, Achievement[]>();
  const bests = new Map<string, number>();
  const seenTypes = new Set<ActivityTypeId>();
  const seenDates = new Set<string>();

  for (const activity of ordered) {
    const earned: Achievement[] = [];

    if (!seenTypes.has(activity.sportType)) {
      seenTypes.add(activity.sportType);
      earned.push({ kind: 'first', value: activity.distanceMeters, previous: null });
    }

    for (const rule of RULES[activity.sportType] ?? []) {
      const value = rule.pick(activity);
      if (value == null || !Number.isFinite(value) || value < rule.minValue || value <= 0) continue;
      const key = `${activity.sportType}:${rule.kind}`;
      const previous = bests.get(key);
      if (previous != null && beats(value, previous, rule.better)) earned.push({ kind: rule.kind, value, previous });
      if (previous == null || beats(value, previous, rule.better)) bests.set(key, value);
    }

    // Streak milestones count any activity type, and are earned once, by the first activity of the day that reached them.
    const firstOfDay = !seenDates.has(activity.localDate);
    seenDates.add(activity.localDate);
    if (firstOfDay) {
      const streak = computeStreak(seenDates, activity.localDate);
      const milestone = STREAK_MILESTONES.find((m) => m === streak);
      if (milestone) earned.push({ kind: `streak_${milestone}` as AchievementKind, value: milestone, previous: null });
    }

    result.set(activity.id, earned);
  }
  return result;
}

/** Most impressive first. */
const PRIORITY: AchievementKind[] = ['fastest_10k', 'fastest_5k', 'top_speed', 'fastest_1k', 'longest', 'elevation', 'streak_30', 'streak_7', 'streak_3', 'first'];

export function sortAchievements(achievements: Achievement[]): Achievement[] {
  return [...achievements].sort((a, b) => PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind));
}

/** Wording for one achievement, per type. */
export function achievementText(kind: AchievementKind, sportType: ActivityTypeId): string {
  const run = sportType === 'running';
  const text: Record<AchievementKind, string> = {
    fastest_10k: 'Your fastest 10 km ever!',
    fastest_5k: 'Your fastest 5 km ever!',
    fastest_1k: 'Your fastest km ever!',
    top_speed: 'Your top speed yet!',
    longest: run ? 'Your longest run ever!' : 'Your longest ride ever!',
    elevation: 'Your biggest climb yet!',
    streak_3: '3-day streak!',
    streak_7: '7-day streak!',
    streak_30: '30-day streak!',
    first: run ? 'Your first run!' : 'Your first ride!',
  };
  return text[kind];
}

/** The one-line banner for the best achievement of an activity, or null. */
export function bannerFor(achievements: Achievement[], sportType: ActivityTypeId): { kind: AchievementKind; text: string } | null {
  const best = sortAchievements(achievements)[0];
  return best ? { kind: best.kind, text: achievementText(best.kind, sportType) } : null;
}
