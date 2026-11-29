import { formatPaceSeconds } from '../tracking/services/PaceCalculator';

export type UnitSystem = 'metric' | 'imperial';

let currentSystem: UnitSystem = 'metric';
/** The user's current choice for non-React code (formatters). The settings store keeps it in sync. */
export const currentUnits = (): UnitSystem => currentSystem;
export function setCurrentUnits(sys: UnitSystem): void {
  currentSystem = sys;
}

export const KM_PER_MILE = 1.609344;
export const METERS_PER_MILE = KM_PER_MILE * 1000;
export const MPS_TO_KMH = 3.6;
export const MPS_TO_MPH = MPS_TO_KMH / KM_PER_MILE;

/**
 * The single home for distance, pace and speed unit conversion. Everything stored and computed stays metric
 * (metres, seconds per km, m/s); these functions only convert for display.
 */
export const distanceUnit = (sys: UnitSystem) => (sys === 'imperial' ? 'mi' : 'km');
export const paceUnit = (sys: UnitSystem) => (sys === 'imperial' ? '/mi' : '/km');
export const speedUnit = (sys: UnitSystem) => (sys === 'imperial' ? 'mph' : 'km/h');
/** Length of one split: a kilometre or a mile. */
export const splitMeters = (sys: UnitSystem) => (sys === 'imperial' ? METERS_PER_MILE : 1000);

export function distanceValue(meters: number, sys: UnitSystem): number {
  return sys === 'imperial' ? meters / METERS_PER_MILE : meters / 1000;
}

/** Distance as text without the unit: "5.00". Invalid input shows 0. */
export function formatDistance(meters: number, sys: UnitSystem, decimals = 2): string {
  return (Number.isFinite(meters) ? distanceValue(Math.max(0, meters), sys) : 0).toFixed(decimals);
}

/** "5.00 km" / "3.11 mi". */
export const formatDistanceWithUnit = (meters: number, sys: UnitSystem, decimals = 2) => `${formatDistance(meters, sys, decimals)} ${distanceUnit(sys)}`;

/** Pace per kilometre (seconds) to `m:ss` in the chosen unit. A mile takes 1.609 times as long as a kilometre. */
export function formatPace(secondsPerKm: number | null | undefined, sys: UnitSystem): string {
  if (secondsPerKm == null || !Number.isFinite(secondsPerKm)) return formatPaceSeconds(null);
  return formatPaceSeconds(sys === 'imperial' ? secondsPerKm * KM_PER_MILE : secondsPerKm);
}

export function speedValue(mps: number, sys: UnitSystem): number {
  return mps * (sys === 'imperial' ? MPS_TO_MPH : MPS_TO_KMH);
}

/** Speed as text without the unit; `--` for unknown or negative values. */
export function formatSpeed(mps: number | null | undefined, sys: UnitSystem, decimals = 1): string {
  if (mps == null || !Number.isFinite(mps) || mps < 0) return '--';
  return speedValue(mps, sys).toFixed(decimals);
}

/** Distance entered in the user's unit (a goal) to metres. */
export function metersFromUnit(value: number, sys: UnitSystem): number {
  return value * (sys === 'imperial' ? METERS_PER_MILE : 1000);
}
