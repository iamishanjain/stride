import { Activity, GPSPoint } from '../../tracking/types/tracking.types';
import { calculateSplits, formatPace } from '../../tracking/services/ActivityAnalytics';
import { getActivityType } from '../../tracking/config/activityTypes';
import { haversineDistanceMeters } from '../../tracking/services/DistanceCalculator';
import { formatSpeedKmh } from '../../tracking/services/PaceCalculator';

export type KmMarker = { km: number; latitude: number; longitude: number; /** Split pace (runs) or speed (rides), already formatted. */ value: string };

const MAX_MARKERS = 16;

/**
 * Positions of each full kilometre along the route, with that kilometre's pace or speed. Distance is measured
 * the same way splits are (inside segments only), so marker n sits exactly where split n ends. Long routes show
 * every k-th marker so the map stays readable.
 */
export function kmMarkers(activity: Pick<Activity, 'points' | 'sportType'>): KmMarker[] {
  const points: GPSPoint[] = activity.points;
  const splits = calculateSplits({ points }).filter((split) => !split.isPartial);
  if (!splits.length) return [];
  const bySpeed = getActivityType(activity.sportType).primaryMetric === 'speed';

  const markers: KmMarker[] = [];
  let travelled = 0;
  let nextKm = 1;
  for (let i = 1; i < points.length && nextKm <= splits.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    if ((a.segmentNumber ?? 0) !== (b.segmentNumber ?? 0)) continue;
    const pair = haversineDistanceMeters(a, b);
    while (pair > 0 && nextKm <= splits.length && travelled + pair >= nextKm * 1000 - 1e-9) {
      const t = (nextKm * 1000 - travelled) / pair;
      const split = splits[nextKm - 1];
      markers.push({
        km: nextKm,
        latitude: a.latitude + (b.latitude - a.latitude) * t,
        longitude: a.longitude + (b.longitude - a.longitude) * t,
        value: bySpeed ? formatSpeedKmh(split.avgSpeedKmh / 3.6) : formatPace(split.paceSecondsPerKm),
      });
      nextKm += 1;
    }
    travelled += pair;
  }
  if (markers.length <= MAX_MARKERS) return markers;
  const step = Math.ceil(markers.length / MAX_MARKERS);
  return markers.filter((marker) => marker.km % step === 0);
}
