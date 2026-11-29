# Features and polish (Workstream 8)

## Done

| Item | What you get | Code |
|---|---|---|
| **Settings and units** | Kilometres or miles (distance, pace min/mi, speed mph, mile splits), theme (system, light, dark), default share map style, audio cues, haptics, weekly goals. Saved on the device, safe against bad or old data. | `features/settings/` (`units.ts` is the one conversion module, 7 tests) |
| **Weekly goal rings** | Home shows an animated ring per goal (distance or time, per type); a gentle pop and haptic once when reached; a prompt to set one if none. | `features/goals/` |
| **Activity calendar** | Year heatmap on Profile (53 weeks, Monday-first, levels relative to your busiest day); tap a day, tap again to open it. DST and year-end safe (tested). | `goals/heatmap.ts`, `ActivityHeatmap.tsx` |
| **Finish summary** | After Finish: confetti once, route draws itself, distance counts up, time and pace (speed for rides), achievements with a medal bounce, Share and Done. | `PostActivitySummary.tsx`, `ui/Confetti.tsx` |
| **Audio cues** | Speaks each kilometre or mile: pace for runs, speed for rides, in the chosen unit. Off by default, silent on web. | `features/audio/` (6 tests) |
| **Delete with undo** | Swipe a feed card left, confirm, then "Deleted · Undo" for 5 seconds; the delete only happens when the time is up. Records and totals refresh. | `SwipeToDelete.tsx`, `UndoToast.tsx`, `AppContent` |
| **Search and filters** | Search title, place and notes; filter by type, distance band and month; clear filters; empty state. | `activities/utils/filter.ts` (6 tests) |
| **Onboarding** | Three screens on first launch: what Stride does, why it wants location (with the permission button), units and a first weekly goal. | `OnboardingScreen.tsx` |
| **Detail polish** | Parallax map that scales on overscroll, header that swaps "Activity" for the title, chart scrubber on the pace/speed and elevation charts (drag to read a value, haptic tick). | `ActivityDetail.tsx`, `ui/LineChart.tsx` |
| **Accessibility** | Hold-to-finish is now a real button with a screen-reader "Finish now" action; swipe delete has a labelled button; live regions on filters and goals. | `ui/motion.tsx` |

Haptics respect the Settings switch everywhere (`tap()`), and the theme setting also drives PanelUI. Changing units remounts the current screen so every number is redrawn.

## Not done (and why)

- **Background tracking.** Skipped on purpose. It means replacing the foreground location watcher that works today with a background task, a foreground service on Android, persistent permissions, and writing points to the database from inside the task. That cannot be verified without a device, and a mistake would break recording. It needs its own session with a phone in hand. What is ready: `expo-task-manager` is installed, the filter, auto-pause and storage pipeline can be called from a task, and the activity-type config already carries the iOS activity type. A ride still records nothing with the screen locked.
- **Merge activities.** Skipped: merging routes, pauses, splits and records correctly (and undoing it) is a feature of its own.
- **Shared-element transition** from a feed card to its detail, and **chart-to-map sync** (highlighting the scrubbed point on the map). The scrubber shows a tooltip only.
- **Elevation in feet.** Elevation stays in metres in both unit systems.
- Share Studio kilometre labels stay per kilometre in miles mode, and its stat sets format with the chosen unit.

## Tests

230 tests in total, 18 new here: unit conversion and settings parsing, goal progress, heatmap, filtering, audio cue wording. Screenshots in `screenshots/after/` (`*-onboarding*.png`, `*-settings.png`, `*-profile-calendar.png`, `*-home-goal.png`, `*-post-activity.png`). The web build cannot open the database, so the summary is shown through a development-only `?summaryPreview=1` harness, and medals, goal progress and the calendar's coloured days are verified through tests, not screenshots.

## Packages and builds

Added `expo-speech` (works in Expo Go). No native rebuild needed.

## Not verified on a device

Swipe gestures, speech output, haptics, the confetti and goal-ring animations, the parallax and the scrubber (gesture-handler on a real touch screen), and the theme override on Android.
