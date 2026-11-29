import { ActivityTypeConfig } from '../config/activityTypes';
import { formatDuration, paceSecondsPerKm } from './PaceCalculator';
import { UnitSystem, distanceUnit, formatDistance, formatPace, formatSpeed, paceUnit, speedUnit, currentUnits } from '../../settings/units';

export type LiveStatInput = {
  distanceMeters: number;
  elapsedSeconds: number;
  movingSeconds: number;
  maxSpeedMps: number;
  currentSpeedMps: number | null;
  stopCount: number;
  autoPaused: boolean;
};

export type LiveStat = { label: string; value: string };
export type LiveStats = { hero: LiveStat & { unit: string }; cells: LiveStat[] };

/**
 * What the live screen shows, driven by the activity type's primary metric:
 * speed types lead with current speed, pace types with distance.
 */
export function buildLiveStats(type: ActivityTypeConfig, input: LiveStatInput, sys: UnitSystem = currentUnits()): LiveStats {
  const dist = formatDistance(input.distanceMeters, sys);
  const du = distanceUnit(sys);
  const su = speedUnit(sys);
  if (type.primaryMetric === 'speed') {
    const avg = input.movingSeconds > 0 && input.distanceMeters > 0 ? input.distanceMeters / input.movingSeconds : null;
    return {
      hero: { label: 'Speed', unit: su, value: formatSpeed(input.autoPaused ? 0 : input.currentSpeedMps, sys, 0) },
      cells: [
        { label: `Distance ${du}`, value: dist },
        { label: 'Moving time', value: formatDuration(input.movingSeconds) },
        { label: `Avg speed ${su}`, value: formatSpeed(avg, sys) },
        { label: `Max speed ${su}`, value: input.maxSpeedMps > 0 ? formatSpeed(input.maxSpeedMps, sys) : '--' },
        { label: 'Total time', value: formatDuration(input.elapsedSeconds) },
        { label: 'Stops', value: String(input.stopCount) },
      ],
    };
  }
  return {
    hero: { label: 'Distance', unit: du, value: dist },
    cells: [
      { label: 'Time', value: formatDuration(input.elapsedSeconds) },
      { label: `Avg pace ${paceUnit(sys)}`, value: formatPace(paceSecondsPerKm(input.distanceMeters, input.elapsedSeconds), sys) },
      { label: `Speed ${su}`, value: formatSpeed(input.elapsedSeconds > 0 ? input.distanceMeters / input.elapsedSeconds : 0, sys) },
    ],
  };
}
