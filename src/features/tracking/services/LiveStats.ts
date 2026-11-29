import { ActivityTypeConfig } from '../config/activityTypes';
import { averagePaceMinutesPerKilometer, averageSpeedKmh, formatDuration, formatPace, formatSpeedKmh } from './PaceCalculator';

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
export function buildLiveStats(type: ActivityTypeConfig, input: LiveStatInput): LiveStats {
  const km = (input.distanceMeters / 1000).toFixed(2);
  if (type.primaryMetric === 'speed') {
    const avg = input.movingSeconds > 0 && input.distanceMeters > 0 ? input.distanceMeters / input.movingSeconds : null;
    return {
      hero: { label: 'Speed', unit: 'km/h', value: formatSpeedKmh(input.autoPaused ? 0 : input.currentSpeedMps, 0) },
      cells: [
        { label: 'Distance km', value: km },
        { label: 'Moving time', value: formatDuration(input.movingSeconds) },
        { label: 'Avg speed km/h', value: formatSpeedKmh(avg) },
        { label: 'Max speed km/h', value: input.maxSpeedMps > 0 ? formatSpeedKmh(input.maxSpeedMps) : '--' },
        { label: 'Total time', value: formatDuration(input.elapsedSeconds) },
        { label: 'Stops', value: String(input.stopCount) },
      ],
    };
  }
  return {
    hero: { label: 'Distance', unit: 'km', value: km },
    cells: [
      { label: 'Time', value: formatDuration(input.elapsedSeconds) },
      { label: 'Avg pace /km', value: formatPace(averagePaceMinutesPerKilometer(input.distanceMeters, input.elapsedSeconds)) },
      { label: 'Speed km/h', value: averageSpeedKmh(input.distanceMeters, input.elapsedSeconds).toFixed(1) },
    ],
  };
}
