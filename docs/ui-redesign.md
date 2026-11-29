# UI redesign and motion (Workstream 3)

Before/after screenshots: `screenshots/before/` (light, previous UI) and `screenshots/after/` (light and dark). Regenerate with `SHOT_DIR=screenshots/after SHOT_SCHEME=dark npm run screenshots`. The folder is git-ignored.

## Design system

- **Tokens** in `src/ui/theme.ts`: light and dark palettes, 4/8 spacing, radii, a 44 pt touch constant and a type scale. Components never hardcode a colour: `createStyles((palette) => ({…}))` rebuilds styles only when the system scheme changes; `useTheme()` is for inline values. PanelUI and `global.css` use the same palette and follow the system scheme.
- **One accent** (Stride orange `#F2530D`, `#FF6A2B` in dark), near-white / near-black surfaces, hairline borders instead of shadows. Rides use a blue second series colour so they never read as runs.
- **Type:** Inter via `@expo-google-fonts/inter`, loaded in `App.tsx` (a failed load falls back to the system font). `src/ui/Text.tsx` maps `fontWeight` to the right Inter file and turns on tabular numerals, so every stat is tabular.
- **Icons:** `src/ui/Icon.tsx`, one SVG stroke set. No emoji or text glyphs remain as icons.
- **Kit:** `Card`, `PressableScale` (optional light haptic), `Chip`, `Metric`, `SectionTitle` in `UiComponents.tsx`; `BottomSheet`, `LineChart`, `RouteThumbnail`, motion helpers in `src/ui/`.

## Screens

| Screen | What changed |
|---|---|
| Home | Greeting, weekly hero (count-up km, animated bars, run/ride split, streak chip), recent activity cards with route thumbnails, all-time totals per type, pull-to-refresh, skeleton while loading |
| Record | Full-bleed map, Run/Ride segmented control with sliding pill, GPS signal chip, big circular Start with pulse, ride disclaimer unchanged |
| Live tracking | Draggable stats sheet (hero stat, secondary grid), Pause/Resume icon morph, hold-to-finish ring, "Stopped" pill, refined 3-2-1 countdown |
| Feed | Virtualised `FlatList` of the same cards; only the first six rows animate |
| Detail | Map header with route draw-in (speed-coloured for rides), editable title and description (saved to the database), prominent Share, stat grid, splits with fastest highlighted, pace/speed graph, elevation profile |
| Profile, tab bar, Map | Clean list rows, sliding tab indicator, centre Record button, full-bleed map |

## Motion

All on the UI thread (Reanimated): staggered entrance (`Appear`), count-up hero number (`CountUp`, animated `TextInput` text), pulse ring, hold-to-finish ring (`HoldRing`), pause/resume morph, sheet drag with spring snap, sliding tab indicator and segmented pill, growing week bars, countdown zoom/fade, route thumbnail stroke draw. The map polyline draw-in steps a point count at ~30 fps for 1.2 s because `react-native-maps` cannot animate polylines natively. Every animation checks `useReducedMotion()` and falls back to the final state. Entrance animations stop after the sixth row so scrolling lists stay static.

## New code with tests

`computeStreak` (DST, month and year ends), `buildLiveStats`. Everything else is presentation and was checked through screenshots only.

## Not done / not verified

- **Not run on a device or simulator.** Screenshots come from the web build, which uses stand-ins for the map, so the native map, gestures (sheet drag), haptics, the Inter fonts and the count-up `TextInput` are unverified. Web shows the final number instead of counting up.
- **No Walk type.** Activity types are one entry in `activityTypes.ts`, but per-type totals, the weekly bars and the DB mapping still assume run and ride. Adding Walk is a separate, small change.
- **Home shows the three newest activities, the feed up to 200** (existing limit). Streak counts any activity type.
- **Share** currently opens the system text-share sheet with a summary line. The image share studio is Workstream 4.
- The "before" screenshots already include the ride-mode UI from Workstream 2.
- `expo-font` and `@expo-google-fonts/inter` were added; both run in Expo Go.
