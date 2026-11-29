# Stride data accuracy report

Scope: every number Stride records, stores or shows (distance, time, pace, speed, splits, elevation, weekly and all-time totals, stored vs recomputed values). Method: read the code end to end, then attack it with synthetic tracks (`src/features/tracking/__fixtures__/tracks.ts`) and a real SQL engine (Node's built-in SQLite behind an expo-sqlite-shaped adapter, `src/database/__testing__/`). `npm test`: 88 tests, all green. Typecheck and lint are clean.

Not verified: real GPS hardware. Everything below is proven on synthetic input, not on a phone.

## Bugs found and fixed

| # | Area | Bug | Impact | Fix | Guarded by |
|---|------|-----|--------|-----|-----------|
| 1 | GPS filter | After a pause, the first fix was compared with the last fix before the pause. If you moved >250 m while paused it was rejected as a "jump", and every later fix was rejected too. | Tracking silently died after a pause. | `GPSTrackFilter`: every start/resume begins a new segment; no distance is measured across it. | `GPSProcessor.test` "keeps tracking after a pause…" |
| 2 | GPS filter | Distance walked while paused (when <250 m) was added to the total. | Inflated distance after every pause. | Same fix as #1. | "does not count the distance walked while paused" |
| 3 | GPS filter | Standing still with a noisy fix (15 m accuracy) walked around the error circle: ~1 km of phantom distance in 10 minutes. | Fake distance at traffic lights, rests, indoors. | Minimum step is now `max(3 m, accuracy radius)`. Residual is bounded by one accuracy radius (~15 m per 10 min). | "does not wander while standing still" |
| 4 | GPS filter | A bad first fix or a tunnel longer than ~80 s (>250 m gap) left the filter anchored on a stale point, rejecting the rest of the activity. | Whole run lost. | Jump guard only applies to short intervals (speed still applies); after 5 consecutive implausible fixes it re-anchors on a new segment. First fix of a segment must be ≤35 m accuracy. | tunnel (60 s, 300 s) and bad-first-fix tests |
| 5 | Location | `watchPositionAsync` was awaited after the effect could already be cleaned up, so the subscription leaked and was never removed. The effect also re-subscribed on every `activityId` change. | Duplicate listeners, battery drain. | Remove immediately if the effect is gone; subscription no longer depends on `activityId`. | Code review only (needs a device). |
| 6 | Time | Final duration was the last 1 s display tick, so up to 1 s was lost; finishing while paused kept the open pause running. | Slightly short times, off-by-one pace. | `finish()` freezes the exact active time and closes an open pause (`computeActiveSeconds`). Timer recomputes immediately on resume from background. | `trackingStore.test` |
| 7 | Formatting | `formatPace` produced `4:60` (ActivityAnalytics) or `4:00` for 4:59.6 (PaceCalculator, minute not carried). Two different implementations existed. | Wrong pace on cards. | One formatter, rounded once. | `PaceCalculator.test` |
| 8 | Formatting | Pace of NaN/Infinity/0 distance, or "5 m in 10 min" (=33 min/km), or >60 min/km rendered as numbers. | Garbage pace for stationary activities. | Pace is `--:--` below 10 m and above 60 min/km. | `PaceCalculator.test` |
| 9 | Splits | Splits ended at the first point past 1 km (not interpolated), measured across segment gaps, and included the pause time in the split time. | Splits not 1 km, pace skewed after pauses, splits not summing to the total. | Interpolated 1000 m boundaries; segment-aware; pauses excluded. | `ActivityAnalytics.test` |
| 10 | Elevation | Raw altitude deltas were summed (every metre of noise counted as climbing) and a missing altitude was treated as 0 m (a 150 m phantom climb). No loss value existed. | Wildly inflated elevation gain. | Carry-forward nulls, smooth, 2 m dead-band; gain, loss, max, min. Split gains sum to the total gain. | elevation tests |
| 11 | Totals | Home "Training totals — All time", the Profile totals, the feed header and "Longest run" were computed from only the 20 most recent activities. | Wrong all-time numbers from the 21st run on. | SQL aggregate `getActivityTotals`. | integration test (25 runs) |
| 12 | Weekly | "This week" and the calendar dots were also built from those 20 rows. The bar chart was Monday-first but the strip used the locale's first day. | Wrong week total, mismatched views. | Week is queried by recorded local date; both views Monday-first. DST-safe calendar arithmetic. | `week.test` (DST weeks, year boundary) |
| 13 | Dates | Grouping fell back to the UTC date (`toISOString`), so a 23:50 run showed as the next day. | Wrong day for evening runs. | `toLocalDateString` everywhere. | `week.test`, integration test |
| 14 | Storage | The finish path stored only distance and time. Avg/best pace, avg/max speed, elevation gain/loss, timezone offset and local date stayed empty. | Stored summary columns were unusable. | `saveActivity` derives and stores them from the points. | integration test |
| 15 | Storage | `insertPoint` read `MAX(sequence_number)` in a separate statement. Overlapping saves picked the same number and hit the UNIQUE index. | Points silently lost ("GPS point could not be saved"). | Sequence allocated inside the INSERT. Verified: the new test fails with `UNIQUE constraint failed` on the old code. | integration test |
| 16 | Storage | First points could race the asynchronously created activity row and fail a foreign key. | Lost first points. | `appendGPSPoint` retries briefly on foreign-key errors. | integration test |
| 17 | Storage | `deleteActivity` could not delete an activity with GPS points (no `ON DELETE CASCADE` on `gps_points`, foreign keys on) and could leave orphans otherwise. | Delete failed or leaked data. | Children deleted explicitly in the transaction; migration 003 removes existing orphans. | integration test |
| 18 | Storage | Finishing while paused left the pause interval open, so `getTotalPausedDuration` kept growing forever. | Growing "paused time". | Open pause closed at the end time; migration 003 repairs old rows. | integration test |
| 19 | Recovery | A run killed mid-recording stayed `recording` forever and never appeared anywhere. `getRecoverableActivities` existed but was never called. | Lost runs after crash/swipe-away. | `recoverInterruptedActivities` runs at launch: rebuilds the run from saved points, subtracts pauses, discards runs with no route. | integration tests |
| 20 | Detail | The detail screen dropped `segmentNumber`, so it could not tell pauses apart. | Detail splits/pace crossed pauses. | Segment carried through. | covered by splits tests |
| 21 | Labels | "Elapsed time" actually shows active time (pauses excluded). | Misleading label. | Labelled "Time". | — |

## Data model note

`activities.elapsed_seconds` and `Activity.elapsedSeconds` hold **active** time (wall clock minus manual pauses). There is no auto-pause yet, so `moving_seconds` equals it. Wall-clock duration is `ended_at - started_at`. Ride mode (Workstream 2) has auto-pause, so for rides `moving_seconds` = active time minus stops; runs keep `moving_seconds = elapsed_seconds`.

## Integrity checker

`verifyActivityIntegrity(activity, options)` in `ActivityAnalytics.ts` recomputes distance, time and splits from the raw points and reports every mismatch (stored vs recomputed distance, time longer than wall clock, split sums, bad coordinates, unordered timestamps, stored splits). It runs in dev builds inside `saveActivity` and logs a warning; the tests use it as an oracle.

## Migration 003

Idempotent clean-up: deletes orphaned points/splits/pauses, closes pauses left open on finished activities, backfills `moving_seconds` and, only where the offset was recorded, `local_date`. Tested by upgrading a v2 database containing real rows.

## Known limitations (not fixed)

1. **No background tracking.** `BackgroundLocationTask` is a stub and `useTracking` uses a foreground `watchPositionAsync`. With the screen locked or the app backgrounded, time keeps running but no points or distance are recorded. Fixing it needs `Location.startLocationUpdatesAsync` with a foreground service (Android), `UIBackgroundModes: location` plus an "always" permission string (iOS), durable persistence in the task, and a development build with on-device testing. Recommended next, and critical for the two-wheeler mode.
2. **Per-second database writes.** The metadata effect in `useAppInitialization` writes the activity row every second while recording. Accurate, but wasteful on battery and I/O. Throttle to every ~10 s.
3. **Feed capped at 200 runs, no pagination.** The totals are now correct, but older runs are not listed.
4. **Feed/history points are a 20-point preview.** `getActivityHistoryPaginated` loads only the first 20 points per run; never run the integrity check on those. The detail screen loads the full route.
5. **Standing-still residual.** GPS noise larger than its reported accuracy can still add up to roughly one accuracy radius (≈15 m) per long stop. Smart auto-pause (Workstream 2) will remove most of it.
6. **Units and activity types.** Distances are km only; every activity is stored as `running` and labelled "Run". Per-type totals (run / ride) now exist; calories are still not shown.
7. **Zero-distance runs** (started and stopped immediately) are still saved and counted as runs.
8. **Calories** are not shown anywhere, so none were audited.
9. **Real-device behaviour** (GPS accuracy values, iOS/Android differences in `speed` and `altitude`, subscription lifecycle) is untested.
