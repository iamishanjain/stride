import { UnitSystem, KM_PER_MILE, distanceUnit, formatSpeed, speedUnit, splitMeters } from '../settings/units';

/** The split number just completed (1, 2, 3…) when the distance has passed a new boundary since the last cue, otherwise null. */
export function completedSplit(distanceMeters: number, lastSpoken: number, sys: UnitSystem): number | null {
  if (!Number.isFinite(distanceMeters) || distanceMeters <= 0) return null;
  const done = Math.floor(distanceMeters / splitMeters(sys) + 1e-9);
  return done > lastSpoken ? done : null;
}

/** "5 minutes 12 seconds" from seconds; speech engines read "5:12" badly. */
export function spokenDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  const minutes = m === 1 ? '1 minute' : `${m} minutes`;
  if (s === 0) return minutes;
  if (m === 0) return `${s} ${s === 1 ? 'second' : 'seconds'}`;
  return `${minutes} ${s} ${s === 1 ? 'second' : 'seconds'}`;
}

type CueInput = {
  split: number;
  /** Seconds it took to cover the last split (moving time for rides). */
  splitSeconds: number;
  sys: UnitSystem;
  primaryMetric: 'pace' | 'speed';
};

/**
 * What to say at each kilometre or mile. Runs hear the split's pace, rides the speed: the same primary-metric rule
 * the screens use. Pace per mile is the split time itself; per kilometre it is the split time scaled to 1 km.
 */
export function buildCue({ split, splitSeconds, sys, primaryMetric }: CueInput): string {
  const unitWord = sys === 'imperial' ? 'mile' : 'kilometre';
  const plural = split === 1 ? unitWord : `${unitWord}s`;
  if (primaryMetric === 'speed') {
    const distanceKm = splitMeters(sys) / 1000;
    const speed = splitSeconds > 0 ? formatSpeed((distanceKm * 1000) / splitSeconds, sys, 0) : '--';
    return `${split} ${plural}. Speed ${speed} ${sys === 'imperial' ? 'miles per hour' : 'kilometres per hour'}.`;
  }
  const secondsPerUnit = sys === 'imperial' ? splitSeconds : splitSeconds * (1000 / splitMeters(sys));
  return `${unitWord.charAt(0).toUpperCase()}${unitWord.slice(1)} ${split}. Pace ${spokenDuration(secondsPerUnit)} per ${unitWord}.`;
}

export { distanceUnit, speedUnit, KM_PER_MILE };
