/** Pace slower than this (60 min/km) means "not really moving" and is shown as "--:--". */
export const MAX_DISPLAY_PACE_SECONDS_PER_KM = 3600;
/** Below this distance a pace is meaningless noise. */
export const MIN_PACE_DISTANCE_METERS = 10;

/** `m:ss` or `h:mm:ss`. Negative and non-finite input is clamped to 0. */
export function formatDuration(seconds: number): string {
  const safeSeconds = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : 0;
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remaining = safeSeconds % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remaining).padStart(2, '0')}`
    : `${minutes}:${String(remaining).padStart(2, '0')}`;
}

export function paceSecondsPerKm(distanceMeters: number, seconds: number): number | null {
  if (!Number.isFinite(distanceMeters) || !Number.isFinite(seconds)) return null;
  if (distanceMeters < MIN_PACE_DISTANCE_METERS || seconds <= 0) return null;
  const pace = seconds / (distanceMeters / 1000);
  return Number.isFinite(pace) ? pace : null;
}

export function averagePaceMinutesPerKilometer(distanceMeters: number, elapsedSeconds: number): number | null {
  const pace = paceSecondsPerKm(distanceMeters, elapsedSeconds);
  return pace == null ? null : pace / 60;
}

/** The single pace formatter: seconds per km in, `m:ss` out (rounded once, so 4:59.6 becomes 5:00). */
export function formatPaceSeconds(secondsPerKm: number | null | undefined): string {
  if (secondsPerKm == null || !Number.isFinite(secondsPerKm) || secondsPerKm <= 0 || secondsPerKm > MAX_DISPLAY_PACE_SECONDS_PER_KM) {
    return '--:--';
  }
  const total = Math.round(secondsPerKm);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Minutes per km in, `m:ss` out. */
export function formatPace(paceMinutes: number | null): string {
  return formatPaceSeconds(paceMinutes == null ? null : paceMinutes * 60);
}

export function averageSpeedKmh(distanceMeters: number, elapsedSeconds: number): number {
  if (!Number.isFinite(distanceMeters) || !Number.isFinite(elapsedSeconds)) return 0;
  if (distanceMeters <= 0 || elapsedSeconds <= 0) return 0;
  return (distanceMeters / 1000) / (elapsedSeconds / 3600);
}

export const MPS_TO_KMH = 3.6;

/** km/h from m/s; `--` for unknown, negative or non-finite values. */
export function formatSpeedKmh(speedMps: number | null | undefined, decimals = 1): string {
  if (speedMps == null || !Number.isFinite(speedMps) || speedMps < 0) return '--';
  return (speedMps * MPS_TO_KMH).toFixed(decimals);
}
