import { create } from 'zustand';
import Storage from 'expo-sqlite/kv-store';
import type { ActivityTypeId } from '../tracking/types/tracking.types';
import { setCurrentUnits } from './units';
import { DEFAULT_SETTINGS, parseSettings, Settings, WeeklyGoal } from './settingsModel';

export type { ThemePreference, GoalMetric, WeeklyGoal, Settings } from './settingsModel';
export { DEFAULT_SETTINGS, parseSettings } from './settingsModel';

type Store = Settings & {
  loaded: boolean;
  update: (patch: Partial<Settings>) => void;
  setGoal: (type: ActivityTypeId, goal: WeeklyGoal | null) => void;
  load: () => Promise<void>;
};

const KEY = 'settings-v1';

const pick = (s: Store): Settings => ({ units: s.units, theme: s.theme, defaultMapStyle: s.defaultMapStyle, audioCues: s.audioCues, haptics: s.haptics, goals: s.goals, onboardingDone: s.onboardingDone });
const persist = (s: Store) => void Storage.setItemAsync(KEY, JSON.stringify(pick(s))).catch(() => undefined);

export const useSettingsStore = create<Store>((set, get) => ({
  ...DEFAULT_SETTINGS,
  loaded: false,
  update: (patch) => {
    set(patch);
    if (patch.units) setCurrentUnits(patch.units);
    persist(get());
  },
  setGoal: (type, goal) => { set((s) => ({ goals: { ...s.goals, [type]: goal } })); persist(get()); },
  load: async () => {
    // A store that cannot be read (web, first launch while the database opens) must not block startup.
    const raw = await Promise.race([Storage.getItemAsync(KEY), new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500))]).catch(() => null);
    const loaded = parseSettings(raw);
    setCurrentUnits(loaded.units);
    set({ ...loaded, loaded: true });
  },
}));

