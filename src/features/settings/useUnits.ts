import { useSettingsStore } from './settingsStore';
import { distanceUnit, formatDistance, formatDistanceWithUnit, formatPace, formatSpeed, paceUnit, speedUnit, splitMeters, UnitSystem } from './units';

/** Reactive, pre-bound unit helpers for components: they re-render when the user changes units. */
export function useUnits() {
  const sys: UnitSystem = useSettingsStore((state) => state.units);
  return {
    sys,
    distance: (meters: number, decimals = 2) => formatDistance(meters, sys, decimals),
    distanceWithUnit: (meters: number, decimals = 2) => formatDistanceWithUnit(meters, sys, decimals),
    distanceUnit: distanceUnit(sys),
    pace: (secondsPerKm: number | null | undefined) => formatPace(secondsPerKm, sys),
    paceUnit: paceUnit(sys),
    speed: (mps: number | null | undefined, decimals = 1) => formatSpeed(mps, sys, decimals),
    speedUnit: speedUnit(sys),
    splitMeters: splitMeters(sys),
  };
}
