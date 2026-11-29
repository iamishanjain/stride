import type { MapStyleId } from '../share/config/mapStyles';
import type { ActivityTypeId } from '../tracking/types/tracking.types';
import type { UnitSystem } from './units';

export type ThemePreference = 'system' | 'light' | 'dark';
export type GoalMetric = 'distance' | 'time';
/** Weekly target: distance in the user's unit (km or mi), or time in minutes. */
export type WeeklyGoal = { metric: GoalMetric; target: number };

export type Settings = {
  units: UnitSystem;
  theme: ThemePreference;
  defaultMapStyle: MapStyleId;
  audioCues: boolean;
  haptics: boolean;
  goals: Record<ActivityTypeId, WeeklyGoal | null>;
  onboardingDone: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  units: 'metric',
  theme: 'system',
  defaultMapStyle: 'light',
  audioCues: false,
  haptics: true,
  goals: { running: null, ride: null },
  onboardingDone: false,
};

/** Merges stored values over the defaults and drops anything malformed, so a bad or old blob can never crash the app. */
export function parseSettings(raw: string | null): Settings {
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const parsed = JSON.parse(raw) as Partial<Settings>;
    const goal = (value: unknown): WeeklyGoal | null => {
      const g = value as Partial<WeeklyGoal> | null;
      return g && (g.metric === 'distance' || g.metric === 'time') && typeof g.target === 'number' && g.target > 0 && Number.isFinite(g.target) ? { metric: g.metric, target: g.target } : null;
    };
    return {
      units: parsed.units === 'imperial' ? 'imperial' : 'metric',
      theme: parsed.theme === 'light' || parsed.theme === 'dark' ? parsed.theme : 'system',
      defaultMapStyle: typeof parsed.defaultMapStyle === 'string' ? (parsed.defaultMapStyle as MapStyleId) : DEFAULT_SETTINGS.defaultMapStyle,
      audioCues: parsed.audioCues === true,
      haptics: parsed.haptics !== false,
      goals: { running: goal(parsed.goals?.running), ride: goal(parsed.goals?.ride) },
      onboardingDone: parsed.onboardingDone === true,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

