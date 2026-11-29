# Ride mode (two-wheelers)

Record a scooter, bike or motorcycle ride next to runs. Speed, not pace, is the headline number.

## How it is wired

Everything type-specific lives in one place, `src/features/tracking/config/activityTypes.ts`: label, primary metric (`pace` | `speed`), GPS filter thresholds, `expo-location` options, auto-pause rule, speed-coloured route, glanceable layout and the one-time disclaimer. Screens read the config (or `describeActivity` in `ActivityFormat.ts`); there is no `if (type === 'ride')` outside of it. Adding a type is one entry in `ACTIVITY_TYPES`.

| Piece | File |
|---|---|
| Config, ride GPS profile (140 km/h, jump guard 450 m / 10 s) | `config/activityTypes.ts` |
| Stop/go state machine shared by live UI and final stats | `services/AutoPause.ts` |
| Moving time, avg moving speed, max speed, stops, per-km split speed | `services/ActivityAnalytics.ts` (`summarizeActivity`) |
| Speed-coloured polyline | `services/RouteColoring.ts`, `TrackingMap` `colorBySpeed` |
| Glanceable stats, type picker, disclaimer, keep-awake | `RideStats`, `ActivityTypePicker`, `RideDisclaimer`, `useRideSafety` |
| Migration 004 (`stop_count`, `avg_moving_speed_mps`; type, max speed and moving time reuse migration-002 columns) | `database/migrations/migration_004.ts` |

## Auto-pause

A stop is confirmed after 8 s below 1 m/s and ends above 1.5 m/s (hysteresis). It is dated from when speed first dropped. The same `AutoPauseDetector` runs live (reported speed, plus a 1 s tick so silence confirms a stop) and over the stored points when the ride is saved, so the "Stopped" banner and the stored moving time use one rule. A manual pause closes any open stop; a stop is never also a pause. All thresholds are constants in the config.

Stored stop time can exceed the real stop by up to about one fix interval: the recorder drops stationary jitter fixes, so a stop ends at the first accepted fix that moved.

## Data

- Existing activities migrate untouched (`sport_type = 'running'`, `stop_count = 0`).
- Totals, the weekly bars and the feed are per type. Ride "time" in totals is moving time; ride averages are speeds, run averages are paces, and the two are never mixed.
- Calories are not shown for either type.

## Not done / not verified

- **Background tracking is still missing.** `app.json` was deliberately not given background-location flags: declaring `ACCESS_BACKGROUND_LOCATION` / `UIBackgroundModes: location` without a working `startLocationUpdatesAsync` task would invite store review problems for nothing. With the screen locked a ride records nothing. `expo-task-manager` is already installed; the task, an Android foreground service and on-device testing are the next step and matter most for rides.
- Nothing was run on a device or simulator. Auto-pause thresholds, the speed estimate (reported `coords.speed` with a displacement fallback) and iOS/Android differences need a real ride.
- Haptics fire on stop/resume only; there is no reduced-motion handling yet because ride mode adds no animations (Workstream 3).
- Distances are km only; no mph.
