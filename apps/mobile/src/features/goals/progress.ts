import { WeeklyGoal } from '../settings/settingsModel';
import { UnitSystem, distanceUnit, distanceValue, formatDistance } from '../settings/units';

export type WeekRow = { distanceMeters: number; movingSeconds: number; elapsedSeconds: number };

export type GoalProgress = {
  current: number;
  target: number;
  /** 0 to 1 (capped), for drawing the ring. */
  fraction: number;
  reached: boolean;
  /** "12.4 / 20 km" style text. */
  label: string;
  unit: string;
};

/** Progress toward a weekly goal from this week's activities of one type. Time uses moving time, falling back to elapsed. */
export function weekProgress(rows: WeekRow[], goal: WeeklyGoal, sys: UnitSystem): GoalProgress {
  const current = goal.metric === 'time'
    ? rows.reduce((sum, r) => sum + (r.movingSeconds > 0 ? r.movingSeconds : r.elapsedSeconds), 0) / 60
    : distanceValue(rows.reduce((sum, r) => sum + r.distanceMeters, 0), sys);
  const fraction = goal.target > 0 ? Math.min(1, Math.max(0, current / goal.target)) : 0;
  const unit = goal.metric === 'time' ? 'min' : distanceUnit(sys);
  const shown = goal.metric === 'time' ? String(Math.round(current)) : formatDistance(current * (sys === 'imperial' ? 1609.344 : 1000), sys, 1);
  return { current, target: goal.target, fraction, reached: current >= goal.target - 1e-9, label: `${shown} / ${goal.target} ${unit}`, unit };
}
