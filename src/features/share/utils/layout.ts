import { Activity } from '../../tracking/types/tracking.types';
import { activityTitle, describeActivity } from '../../tracking/services/ActivityFormat';
import { summarizeActivity } from '../../tracking/services/ActivityAnalytics';
import { getActivityType } from '../../tracking/config/activityTypes';
import { formatDuration, paceSecondsPerKm } from '../../tracking/services/PaceCalculator';
import { UnitSystem, formatDistanceWithUnit, formatPace, formatSpeed, paceUnit, speedUnit, currentUnits } from '../../settings/units';

export type RatioId = 'story' | 'portrait' | 'square';
export const RATIOS: { id: RatioId; label: string; width: number; height: number }[] = [
  { id: 'story', label: '9:16', width: 9, height: 16 },
  { id: 'portrait', label: '4:5', width: 4, height: 5 },
  { id: 'square', label: '1:1', width: 1, height: 1 },
];

/** Output width in pixels; height follows the ratio (1080 × 1920 for stories). */
export const EXPORT_WIDTH = 1080;

export function canvasSize(ratio: RatioId, maxWidth: number, maxHeight: number): { width: number; height: number } {
  const { width: rw, height: rh } = RATIOS.find((r) => r.id === ratio) ?? RATIOS[0];
  const scale = Math.min(maxWidth / rw, maxHeight / rh);
  return { width: Math.floor(rw * scale), height: Math.floor(rh * scale) };
}

export type { TemplateId } from './templates';
export { templateAvailability } from './templates';

export type ShareStat = { label: string; value: string };
export type StatSetId = 'summary' | 'detail';

/**
 * The stat sets offered for an activity. Which stats a set holds comes from the activity type's primary
 * metric, so rides get speed-based sets and runs pace-based ones without branching on the type here.
 */
export function statSetsFor(activity: Pick<Activity, 'sportType'>): { id: StatSetId; label: string }[] {
  return getActivityType(activity.sportType).primaryMetric === 'speed'
    ? [{ id: 'summary', label: 'Distance · Time · Speed' }, { id: 'detail', label: 'Distance · Avg · Max speed' }]
    : [{ id: 'summary', label: 'Distance · Time · Pace' }, { id: 'detail', label: 'Distance · Time · Elevation' }];
}

export function buildShareStats(activity: Activity, set: StatSetId, sys: UnitSystem = currentUnits()): ShareStat[] {
  const type = getActivityType(activity.sportType);
  const summary = summarizeActivity(activity);
  const km = { label: 'Distance', value: formatDistanceWithUnit(activity.distanceMeters, sys) };
  const headline = describeActivity(activity);
  if (type.primaryMetric === 'speed') {
    const moving = activity.movingSeconds ?? summary.movingSeconds;
    const avg = moving > 0 && activity.distanceMeters > 0 ? activity.distanceMeters / moving : null;
    const max = activity.maxSpeedMps ?? summary.maxSpeedMps;
    return set === 'summary'
      ? [km, { label: headline.time.label === 'Moving' ? 'Moving time' : 'Time', value: headline.time.value }, { label: 'Avg speed', value: `${formatSpeed(avg, sys)} ${speedUnit(sys)}` }]
      : [km, { label: 'Avg speed', value: `${formatSpeed(avg, sys)} ${speedUnit(sys)}` }, { label: 'Max speed', value: `${max ? formatSpeed(max, sys) : '--'} ${speedUnit(sys)}` }];
  }
  const time = { label: 'Time', value: formatDuration(activity.elapsedSeconds) };
  return set === 'summary'
    ? [km, time, { label: 'Pace', value: `${formatPace(paceSecondsPerKm(activity.distanceMeters, activity.elapsedSeconds), sys)} ${paceUnit(sys)}` }]
    : [km, time, { label: 'Elevation', value: `${Math.round(summary.elevationGainMeters)} m` }];
}

export type OverlayOptions = {
  showRoute: boolean;
  showStats: boolean;
  showTitle: boolean;
  showDate: boolean;
  showElevation: boolean;
  showWatermark: boolean;
  statSet: StatSetId;
  textColor: 'white' | 'black' | 'accent';
  routeColor: 'white' | 'black' | 'accent' | 'speed';
  routeWidth: 3 | 5 | 8;
  /** `neon` adds a soft glow around the line. */
  routeStyle: 'solid' | 'neon';
  markers: 'dots' | 'flags' | 'none';
  /** Kilometre markers with the split pace or speed. */
  kmLabels: boolean;
  /** 0 – 0.6 darkening over photos so text stays readable. */
  scrim: number;
};

export const DEFAULT_OVERLAY: OverlayOptions = {
  showRoute: true,
  showStats: true,
  showTitle: true,
  showDate: true,
  showElevation: false,
  showWatermark: true,
  statSet: 'summary',
  textColor: 'white',
  routeColor: 'accent',
  routeWidth: 5,
  routeStyle: 'solid',
  markers: 'dots',
  kmLabels: false,
  scrim: 0.25,
};

export { activityTitle };
