# Stride — Master Prompt

> Paste everything below the line into Claude Code, from the project root.

---

You are a senior React Native / Expo engineer and product designer. Work in the **Stride** repo (Expo SDK 58, React Native 0.88, Expo Router-style structure under `src/`, Reanimated 4, react-native-maps, expo-sqlite, zustand, uniwind/tailwind, `panelui-native`). Stride is a Strava-style activity tracker. Deliver **four workstreams** in the order below. Do not skip ahead: correctness first, then the new mode, then UI, then sharing.

## Ground rules (read first)

1. Read `AGENTS.md`. Expo APIs have changed: before touching any Expo/RN API, check the SDK 58 docs (`https://docs.expo.dev/versions/v58.0.0/`, `https://docs.expo.dev/llms.txt`). Do not code from memory.
2. Install packages only with `npx expo install <pkg>`. Prefer Expo modules. Likely needed: `expo-image-picker`, `expo-sharing`, `expo-media-library`, `expo-haptics`, `react-native-view-shot`, `expo-font` plus a Google font package. Tell me which need a **development build** (not Expo Go).
3. Use the `panelui` skill and PanelUI MCP tools (`panelui_get_project_info`, `panelui_search_components`) before writing custom UI.
4. Work in small commits-worth of steps. After each workstream run `npm run typecheck`, `npm run lint`, `npm test`. Fix everything before moving on. Never commit unless I ask.
5. Existing uncommitted work is mine. Don't revert it; build on it. Don't edit `ios/` or `android/`.
6. Keep feature code inside `src/features/<feature>/`, shared UI in `src/ui/`. Keep it cross-platform (iOS, Android, and the web fallback already used by `TrackingMap.web.tsx` and Playwright screenshots).
7. At the end, give me a report: what changed, what you verified, what you could NOT verify (e.g. real-device GPS), and any follow-ups.

---

## Workstream 1 — Data accuracy audit (do this FIRST)

Goal: prove that every number Stride shows is correct, or fix it.

**Audit scope** (read the code, then write tests that attack it):
- `DistanceCalculator`, `GPSProcessor`, `PaceCalculator`, `ActivityAnalytics`, `trackingStore`, `useTracking`, `useTrackingTimer`, `BackgroundLocationTask`, `SplitRepository`, `PauseRepository`, `GPSPointRepository`, `ActivityRepository`, `databaseUtils`.
- UI consumers: Home (`ProgressOverview`, `WeeklyActivityCalendar`, `RecentActivitiesSection`), Activity feed/detail, `ActivityCard`, `ActivityDetail`, `PaceSection`, `SplitsSection`, `TrackingStats`.

**Check each of these explicitly and report pass/fail:**
- Haversine distance vs known reference distances (e.g. a 1 km straight line, a closed loop, a zig-zag). Tolerance stated in the test.
- GPS noise handling: drop points with poor accuracy, impossible jumps (speed spikes), stationary jitter, duplicate timestamps, out-of-order points, and the first-fix point. Distance must not grow while standing still.
- **Elapsed time vs moving time**: pauses (manual and auto) must be excluded from moving time and from pace/speed. App backgrounded, phone locked, app killed and restored mid-activity — time and distance must survive.
- Pace (min/km) and speed (km/h): current, average, best; format edge cases (0 distance, <1 s, pace ≥ 60 min/km, infinity/NaN must never render).
- Splits: per-km split boundaries are interpolated correctly, the final partial split is labelled correctly, splits sum to total distance and total moving time.
- Elevation gain/loss: smoothed, not summed from raw noisy altitude.
- Calories (if shown): formula documented, depends on activity type and user weight, and is clearly labelled as an estimate.
- Aggregations: weekly totals, streaks, calendar dots, "recent activities" — verify timezone/day-boundary handling (activity at 23:50 or 00:10, week starting Monday vs Sunday, DST), unit conversions (km/mi), rounding consistency between feed, detail and home.
- DB: migrations are idempotent, foreign keys/cascades work, no orphaned GPS points/splits/pauses on delete, totals stored on the activity match totals recomputed from raw points.

**Deliverables:**
- A fixture-based test suite (jest, `**/*.test.ts`) with synthetic GPX-like tracks (straight line, loop, noisy standing-still, pause/resume, tunnel gap, two-wheeler high-speed track). Put fixtures in `src/features/tracking/__fixtures__/`.
- An **invariant checker** `verifyActivityIntegrity(activity)` that recomputes distance/time/splits from raw points and compares with the stored values; run it in tests and (dev-only) log mismatches.
- A short `docs/data-accuracy-report.md`: every bug found, root cause, fix, and the test that now guards it.
- Fix every bug you find. If a fix changes stored data semantics, add a migration (next number after `migration_002`).

---

## Workstream 2 — Two-Wheeler Ride Mode (scooty / bike / motorcycle)

Add a new activity type, **"Ride"** (two-wheeler), alongside the existing types, selectable from the Record screen with a clear, Strava-like mode picker.

**Behaviour differences from running/cycling:**
- Primary metric is **speed (km/h / mph)**, not pace. Show: current speed, average moving speed, **max speed**, distance, moving time, elapsed time, stops count, elevation gain.
- GPS tuning for vehicle speeds: higher update rate, speed up to ~140 km/h accepted, jump filter based on vehicle physics, not running physics. Use `expo-location` accuracy/distance-interval settings appropriate for driving; verify against SDK 58 docs, including background location configuration in `app.json` / config plugins.
- Auto-pause at traffic lights (speed < threshold for N seconds) with a visible "Stopped" state; resume automatically. Threshold is configurable constants, not magic numbers.
- Splits per km with average speed per split (not pace).
- Speed colouring on the route polyline (slow → fast gradient) in the live map and detail map.
- **Safety:** large high-contrast glanceable stats, big stop/pause buttons, optional "keep screen on", haptics, and a one-time disclaimer ("Don't operate the phone while riding"). No interaction required while moving. Respect `prefers-reduced-motion`.
- Stats, feed cards, home totals and the weekly calendar must show rides correctly and separately from runs (per-type totals, never mix pace and speed).
- Calories: do **not** reuse running formulas for rides; either omit or use a clearly labelled estimate.

**Implementation requirements:**
- Extend `tracking.types.ts` and DB schema via a new migration (activity type column/enum, max speed, avg moving speed, stop count). Existing activities must migrate untouched.
- Make activity-type behaviour data-driven: a single `activityTypes` config (label, icon, primary metric, unit formatter, GPS profile, filter thresholds, auto-pause rule). No `if (type === 'ride')` scattered across the code.
- Add unit tests for ride analytics (max/avg speed, auto-pause, splits) with the high-speed fixture.

---

## Workstream 3 — Strava-grade UI redesign + motion

Current UI is not good. Redesign it to feel like **Strava**: clean, confident, content-first, lots of whitespace, strong typography, one accent colour.

**Design system (put in `src/ui/theme.ts` + `UiComponents.tsx`, expose tokens, don't hardcode):**
- Palette: near-white / near-black surfaces, a single orange accent (Strava-like, but make it Stride's own — don't copy logos, names or assets), neutral greys, semantic colours. Full **light and dark** support following system theme.
- Typography: one clean sans (e.g. Inter / similar via `expo-font`), tabular numerals for all stats, a clear scale (hero stat 48–64, title 24, body 15–16, caption 12–13). Bold, big numbers; muted labels.
- Spacing on an 4/8 grid, 12–16 px card radius, hairline dividers instead of heavy borders/shadows, 44 pt minimum touch targets.
- Icons: consistent set (e.g. via `react-native-svg` or an Expo icon package), no emoji as icons.

**Screens to redesign (keep behaviour, change presentation):**
- **Home**: greeting header, weekly summary hero (big total distance, week bar chart / activity dots), streak, recent activities as clean feed cards (mini route thumbnail, title, 3 key stats), pull-to-refresh, skeleton loaders.
- **Record**: full-bleed map, activity type selector (Run / Ride / Walk / etc.) as a segmented control or bottom sheet, big circular **Start** button, GPS signal chip, countdown overlay refined (3-2-1 with scale/fade).
- **Live tracking**: hero stat (time or distance), 3–4 secondary stats in a grid, slide-up stats sheet over the map, big Pause / Resume / Finish (hold-to-finish with a progress ring).
- **Activity feed + Activity detail**: Strava-style detail page: map header with route, title/description edit, stat grid, splits bar chart (relative bar widths, fastest split highlighted), pace/speed graph, elevation profile, share button prominently placed.
- **Profile + Bottom navigation**: clean tab bar, centre Record action button, subtle active indicators.

**Motion (Reanimated 4, 60 fps, UI-thread worklets):**
- Screen/list entrance: staggered fade+translate for cards; count-up animation for hero numbers.
- Pressable feedback: scale 0.97 + haptic light impact on primary actions.
- Start button pulse while idle; ring progress for hold-to-finish; animated pause/resume morph.
- Route polyline "draw-in" animation on the activity detail map.
- Shared transitions / smooth sheet gestures (gesture-handler + Reanimated), skeleton shimmer, animated tab indicator.
- Respect reduced-motion settings; no animation may block JS thread or cause list jank. Avoid animating layout in long lists.

**Process:** use PanelUI components where they fit; otherwise build in `src/ui/`. Use the existing Playwright screenshot setup (`npm run screenshots`) to capture before/after of each screen in light and dark and show me them.

---

## Workstream 4 — Strava-style Share Studio (route + photo overlay)

Tapping the **share icon** on an activity opens a full-screen **Share Studio** (`src/features/share/`), modelled on Strava's share flow.

**Share Studio layout:**
- Top: close button, preview canvas (9:16 story ratio by default; also 1:1 and 4:5 via a ratio toggle).
- Bottom: horizontally scrolling **template/background picker** with large thumbnails:
  1. **Map** — styled map with the route polyline drawn (use `react-native-maps` snapshot, or render the polyline with `react-native-svg` over a map snapshot; verify the best-supported approach for SDK 58 and handle web fallback).
  2. **Route only** — transparent background, just the route line (white / orange), for overlaying anywhere.
  3. **My photo** — pick from library or take a photo (`expo-image-picker`, request permissions properly), pinch/pan to reposition and crop, then overlay the route and stats on it.
  4. **Stats card** — solid or gradient background with big stats.
- **Overlays on any template:** route line, distance, time, pace/speed, elevation, date, activity title, and a small "Stride" watermark. Each element toggleable, stat set switchable (e.g. Distance+Time+Pace / Distance+Speed+Max speed for rides).
- **Customisation:** text colour (white/black/accent), route colour & thickness, drag-and-reposition + pinch-scale for the stats block and route overlay (gesture-handler + Reanimated), optional photo dim/gradient scrim so text stays readable.
- **Output:** `react-native-view-shot` → high-res PNG (and transparent PNG for the route-only template). Buttons: **Share** (`expo-sharing` system sheet) and **Save to gallery** (`expo-media-library`, with permission handling and a success toast). Show a loading state while rendering.
- Ride activities must show speed-based stats and speed-coloured routes in the share output.

**Edge cases to handle:** no GPS points (indoor/short activity) → hide map/route templates with an explanation; very long routes → simplify polyline (Douglas–Peucker) for rendering; permission denied → inline recovery UI; huge photos → downscale before compositing; dark/light map style; web fallback when native modules are missing.

---

## Verification & definition of done

- `npm run typecheck`, `npm run lint`, `npm test` all pass.
- New tests: accuracy suite, ride-mode analytics, polyline simplification, formatters, migration (old → new schema).
- `docs/data-accuracy-report.md` written; screenshots (before/after, light/dark) of Home, Record, live tracking, Detail, Share Studio.
- Manual checklist I can run on a device: record a short run, record a ride (simulate speed if needed), pause/resume, kill app mid-activity and recover, view on Home/feed/detail, open Share Studio with each template, share and save an image.
- Final report lists: files added/changed, packages installed (and whether a dev build is required), known limitations, and anything unverified.

Begin with Workstream 1. Before writing code, give me a short plan (files you'll read, risks you suspect), then proceed.


---
---

# ROUND 2: Locate, Feed Cards, More Maps, Delight

Round 1 (Workstreams 1 to 4) is built: accurate data, ride mode, redesigned UI with motion, Share Studio. Round 2 builds on it. Ground rules from the top of this file still apply and are repeated where they bite:

- Read the Expo SDK 58 docs for any Expo API before using it. Install with `npx expo install`. Never edit `ios/` or `android/`.
- Do not trust numbers you cannot recompute. Anything new that shows a stat (achievements, records, goals) needs a pure function and unit tests, tested with the fixtures in `src/features/tracking/__fixtures__/tracks.ts`.
- Use the design tokens in `src/ui/theme.ts` (light and dark), `createStyles`, the `Text` and `Icon` components. No hardcoded colours, no emoji icons. Every animation uses Reanimated on the UI thread and respects `useReducedMotion()`. Never animate rows that mount while scrolling.
- Everything type-specific stays data-driven in `config/activityTypes.ts`. No `if (type === 'ride')` in screens.
- Do not copy another app's logo, name, icons or artwork. Take the layout ideas only, in Stride's own look.
- Work one workstream at a time, run `npx tsc --noEmit`, `npx expo lint` and `npx jest` after each, and finish with what is unverified on a real device. Commit only when I ask.

Reference for Workstream 6: a fitness-feed card with this structure, top to bottom. Header row (round photo, name, "Yesterday at 7:42 AM", a sport icon plus the place name, for example "Jaipur Municipal Corporation, Rajasthan"). Bold title ("Morning Run"). A stat row (Distance, Pace, and on the right an Achievements count with small medal icons). A highlighted banner for the best achievement ("Your fastest mile ever!"). A large full-width map with a thick orange route on a soft, low-contrast map style (parks green, roads white). A short friendly prompt row. A bottom action row: like, comment, share. Rebuild this in Stride's own style.

## Workstream 5: Every map opens on where I am

**Problem:** maps open on a world view or a stale place. Wherever the user sees a live map, it must find them quickly and stay on them.

**Requirements**
- Applies to the Map tab, the Record screen map, and any live map. The activity detail and Share Studio maps keep fitting the finished route (do not centre them on the user).
- **Fast first fix:** on mount, centre immediately on `Location.getLastKnownPositionAsync` (if it is recent and accurate enough), then refine with `getCurrentPositionAsync`. Show a "Locating you" state with a subtle pulse until the first fix. Cache the last known position locally so even a cold start opens near the right city.
- **Follow mode:** the map follows the user while they move. If they pan or zoom, follow turns off and a **recenter button** appears (animated in); tapping it re-enables follow and animates back. Add a heading-up toggle (compass rotation) where supported.
- **Location dot:** a custom marker with an accuracy circle (radius from the fix accuracy), a heading cone when moving, and a smooth animated position (not jumping).
- **Zoom behaviour:** street-level zoom by default; while recording, zoom out slightly when speed is high (rides) and in when slow. Constants in config, not magic numbers.
- **Permissions:** foreground permission requested properly with an explanation first. If denied, show an inline card ("Turn on location to see yourself on the map") with an Open Settings button and a fallback view. If location services are off, say so. Never leave a blank or world-view map without explanation.
- **Battery:** only subscribe to location while a map screen is visible or recording. Use sensible accuracy and intervals per activity type. Stop subscriptions when the screen unmounts.
- **Web:** keep the existing fallback and use `navigator.geolocation` where available.
- Verify against the SDK 58 `expo-location` and `react-native-maps` docs. List anything you could not test.
- Tests: pure helpers for choosing the camera (zoom from speed, follow-mode state machine, stale-fix rule) with unit tests.

## Workstream 6: Strava-style activity cards on the landing page

Replace the current Recent activity cards on Home (and use the same card in the Feed) with a richer card modelled on the reference described above, in Stride's own style.

**Card contents**
1. **Header:** profile photo, name, relative time ("Yesterday at 7:42 AM", "Today", weekday after that), a type icon (run or ride) and the **place name**. Get the place name by reverse geocoding the start point with `expo-location` `reverseGeocodeAsync`, store it on the activity (new nullable column via a new migration, backfill lazily, never block rendering, never call it in a loop for the whole history, rate limit and cache). Show "City, Region" without street details. If it fails, show nothing rather than an error.
2. **Title:** the activity title (generated "Morning Run" or the user's own).
3. **Stat row:** Distance, then Pace (runs) or Avg speed (rides), then an **Achievements** count on the right with small medal icons.
4. **Highlight banner:** the single best achievement for that activity ("Fastest 5 km ever", "Longest run", "Your fastest km ever", "Longest ride", "New top speed"), with a medal icon on a tinted rounded panel. Hide it when there is none.
5. **Large map:** full card width, about 16:10, showing the route in Stride's accent colour on a soft style. Draw the route as an SVG over a cached map snapshot (generate lazily when the card first appears, cache the file by activity id and map style, fall back to the vector thumbnail while it loads). Never mount a live `MapView` per card. Support light and dark map styles.
6. **Action row:** like, comment and share icons. Likes and comments are local only (a note field per activity is fine) and must be stored. Share opens the Share Studio. Animate the like with a pop and a haptic.
7. **Friendly prompt row** under the map when there is room ("Way to go! Keep your streak alive") that changes with context (streak, weekly goal progress, first activity of the week). Keep it short and never repeat the same line twice in a row.

**Achievements engine (pure, tested)**
- Add `src/features/achievements/`: given an activity and the user's history, return the achievements it earned. Start with: fastest 1 km, fastest 5 km, fastest 10 km (best rolling distance windows inside one segment, never across pauses), longest run, longest ride, top ride speed, biggest elevation gain, first activity, streak milestones (3, 7, 30 days). Rides use speed and runs use pace, never mixed.
- Compute on save and store (new table and migration, idempotent, old data backfilled lazily in the background). A record must only be awarded if it beats all earlier activities of the same type, with ties not counting.
- Tests with synthetic tracks: exact best windows, pauses, ties, ordering by date, backfill and idempotency.
- A **Records** screen reachable from Profile listing personal bests per type, with the date and a link to the activity.

**Animation for the cards:** staggered entrance for the first screenful, map image fades in (blur-up), the route draws in once when the card first becomes visible, stat numbers count up once, banner slides in, press scale with haptic. Reduced motion shows the final state.

## Workstream 7: More maps in the Share Studio

Today the Share Studio has one map look. Add a set of selectable **map styles** like a fitness app's share screen, and more layouts.

**Map styles (a data-driven list, one entry per style, each with a thumbnail)**
- Light (clean, low contrast), Dark, Satellite, Hybrid (satellite with labels), Terrain, and **Minimal** (flat colour, no labels, route only on soft shapes). On iOS use `mapType` and `userInterfaceStyle`; on Android use `mapType` and `customMapStyle` JSON. Keep each style's JSON in its own file. Add a monochrome accent variant (all map colours tinted toward the accent) if it can be done with custom styles.
- **Route styles:** solid, speed-coloured (rides), and a glowing neon line; start and finish markers selectable (dots, flags, none); optional pace or speed labels at each kilometre.
- **Map layouts (templates):** full-bleed map with stats at the bottom, map in a rounded card over a gradient with big stats above, map plus elevation profile strip, map plus splits bar chart, and a "poster" layout (title, large route, stats grid, date). Each is a template entry, not a code branch.
- **Zoom and crop:** let the user pinch and pan the map template before capturing (re-snapshot at the chosen region), with a "fit route" reset. Keep the route aligned with the snapshot using the existing `pointForCoordinate` approach and keep the schematic fallback.
- Style thumbnails render from a cached snapshot of the activity's own route when possible.
- **Performance and failure handling:** snapshots are cached per (activity, style, ratio, region), a failed snapshot falls back clearly, and nothing blocks the UI thread.
- Tests: pure style registry and layout metadata, snapshot cache keys, region maths. Add screenshots of each style (light and dark) to `screenshots/after/`.

## Workstream 8: More features and a more impressive UI

Pick up to the items below in order, stop when quality would suffer, and report what you skipped.

**New functionality**
1. **Weekly goal:** set a distance or time goal per type, shown as an animated progress ring on Home with a gentle celebration when reached. Stored locally, edited in Profile.
2. **Activity calendar heatmap** on Profile (a year grid, darker for more distance, tap a day to open that day's activities). Use local dates, tested for DST and year boundaries.
3. **Post-activity summary screen** right after finishing: confetti once, an animated count-up of distance and time, the route drawing itself, achievements earned (with a medal animation), and a prominent **Share** button.
4. **Auto-pause control and audio cues** per type (a spoken or beeped "kilometre 3, 5:12 pace" using `expo-speech`, switchable in settings).
5. **Settings screen:** units (km or miles with correct conversion everywhere, min/km or min/mile, km/h or mph), theme (system, light, dark), map style default, audio cues, haptics, goal. Unit conversion lives in one tested module.
6. **Delete, edit and merge** activities: swipe actions in the feed, confirm before delete, undo toast for a few seconds.
7. **Search and filter** in the feed (by type, month, distance range).
8. **Background tracking** (the biggest functional gap): `Location.startLocationUpdatesAsync` with a foreground service on Android and background location on iOS, durable point saving inside the task, a persistent "recording" notification, and a clear permission explainer. Needs a development build. Verify against the SDK 58 docs, add the plugin options only once the task is implemented, and write a manual device checklist. If this cannot be finished safely, stop and tell me what is left.

**UI polish and motion (apply across screens, with restraint)**
- Hero header on the activity detail with parallax (map scrolls slower than content) and a collapsing title.
- Shared-element style transition from a feed card to its detail (map and title animate into place) using Reanimated layout or shared transitions where supported; otherwise a clean fade and scale.
- Animated charts: line and bar charts draw in once; tapping or dragging on a chart shows a scrubber with a floating tooltip and a haptic tick, and highlights the matching point on the map.
- Skeleton shimmer for every loading state, pull-to-refresh with a branded indicator, animated empty states with an illustration drawn in SVG.
- Subtle depth: gradient accents on hero cards, glass-style bottom bars where supported, smooth tab-bar transitions, bounce on achievement medals.
- A short first-run onboarding (3 screens, location explanation, choose units and first goal).
- Accessibility: every control labelled, minimum 44 pt targets, dynamic type tolerated, contrast checked in both themes, all animations skippable.

## Round 2 definition of done

- `npx tsc --noEmit`, `npx expo lint`, `npx jest` pass, with new tests for every pure module above.
- `npm run screenshots` updated: Home cards, Map with recenter button, each Share Studio map style in light and dark, Records, Settings, post-activity summary. Show me before and after.
- Update `docs/` with one page per workstream: what changed, files, packages and whether a new native build is required, what is unverified.
- A manual device checklist I can run: location opens on me in a fresh install, follow and recenter, reverse-geocoded place on cards, achievements on a recorded run, every share map style, background recording with the screen locked.
- Final report: files added or changed, packages installed, known limitations, anything unverified.

Start with Workstream 5. Before writing code, give me a short plan (files you will read, risks you suspect), then proceed one workstream at a time.
