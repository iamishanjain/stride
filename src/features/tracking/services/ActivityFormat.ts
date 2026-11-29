import { ActivityTypeConfig, getActivityType } from '../config/activityTypes';
import { Activity } from '../types/tracking.types';
import { formatDuration, paceSecondsPerKm } from './PaceCalculator';
import { UnitSystem, formatPace, formatSpeed, paceUnit, speedUnit, currentUnits } from '../../settings/units';

export type ActivityHeadline = {
  type: ActivityTypeConfig;
  /** The one number this type is judged by: pace for runs, speed for rides. */
  primary: { label: string; unit: string; value: string };
  time: { label: string; value: string };
};

/** Type-aware headline numbers for cards and lists, so no screen branches on the activity type itself. */
export function describeActivity(activity: Pick<Activity, 'sportType' | 'distanceMeters' | 'elapsedSeconds' | 'movingSeconds'>, sys: UnitSystem = currentUnits()): ActivityHeadline {
  const type = getActivityType(activity.sportType);
  if (type.primaryMetric === 'speed') {
    const moving = activity.movingSeconds ?? activity.elapsedSeconds;
    return {
      type,
      primary: { label: 'Avg speed', unit: speedUnit(sys), value: formatSpeed(moving > 0 && activity.distanceMeters > 0 ? activity.distanceMeters / moving : null, sys) },
      time: { label: 'Moving', value: formatDuration(moving) },
    };
  }
  return {
    type,
    primary: { label: 'Pace', unit: paceUnit(sys), value: formatPace(paceSecondsPerKm(activity.distanceMeters, activity.elapsedSeconds), sys) },
    time: { label: 'Time', value: formatDuration(activity.elapsedSeconds) },
  };
}

export function partOfDay(timestamp: number): 'Morning' | 'Afternoon' | 'Evening' | 'Night' {
  const hour = new Date(timestamp).getHours();
  if (hour >= 5 && hour < 12) return 'Morning';
  if (hour >= 12 && hour < 17) return 'Afternoon';
  if (hour >= 17 && hour < 21) return 'Evening';
  return 'Night';
}

/** The user's title if they set one, otherwise "Morning Run" / "Evening Ride". */
export function activityTitle(activity: Pick<Activity, 'title' | 'startedAt' | 'sportType'>): string {
  const custom = activity.title?.trim();
  return custom ? custom : `${partOfDay(activity.startedAt)} ${getActivityType(activity.sportType).label}`;
}
