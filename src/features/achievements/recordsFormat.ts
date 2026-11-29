import { AchievementKind } from './timeline';
import { formatDuration } from '../tracking/services/PaceCalculator';
import { UnitSystem, formatDistanceWithUnit, formatPace, formatSpeed, paceUnit, speedUnit, currentUnits } from '../settings/units';

const WINDOW_KM: Partial<Record<AchievementKind, number>> = { fastest_1k: 1, fastest_5k: 5, fastest_10k: 10 };

export function recordLabel(kind: AchievementKind, sportType: 'running' | 'ride'): string {
  const km = WINDOW_KM[kind];
  if (km) return `Fastest ${km} km`;
  switch (kind) {
    case 'longest': return sportType === 'ride' ? 'Longest ride' : 'Longest run';
    case 'top_speed': return 'Top speed';
    case 'elevation': return 'Biggest climb';
    default: return kind;
  }
}

/** The value of a record in the units people read it in, plus an optional secondary line (pace for a fast window). */
export function formatRecord(kind: AchievementKind, value: number, sys: UnitSystem = currentUnits()): { primary: string; secondary: string | null } {
  const km = WINDOW_KM[kind];
  if (km) return { primary: formatDuration(value), secondary: `${formatPace(value / km, sys)} ${paceUnit(sys)}` };
  switch (kind) {
    case 'longest': return { primary: formatDistanceWithUnit(value, sys), secondary: null };
    case 'top_speed': return { primary: `${formatSpeed(value, sys)} ${speedUnit(sys)}`, secondary: null };
    case 'elevation': return { primary: `${Math.round(value)} m`, secondary: null };
    default: return { primary: String(value), secondary: null };
  }
}
