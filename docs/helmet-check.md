# Helmet check, data-layer filters, tap lag and maps (round 3)

## 1. Helmet check before every ride

Pressing Start on a ride now opens **Before you ride**: a front-camera selfie, checked on the phone. Order: location permission → helmet selfie → safety notice → countdown. Runs are unaffected (the rule is `safety.helmetCheck` on the activity type).

- **Only a confident "helmet" starts the ride.** A bare head, an unclear picture, a missing camera permission, a missing model and any error all keep Start locked, with a clear message and **Take another selfie**. A helmet in your hand is not enough: a confident bare head always blocks, and the helmet score must beat it.
- **Privacy:** the photo is taken fresh (no gallery), analysed on the device with TensorFlow Lite, never uploaded, and the files are deleted right after the check.
- Code: `src/features/safety/` (verdict rules, gate decisions, image-to-tensor, detector interface, camera screen, result card). 12 tests.

### You must supply the model (not included)

I did not download or invent a model: a gate backed by a model that cannot really detect helmets would give false safety. Until one is installed, **ride start is blocked** with "Helmet check is not set up" (development builds show a "Skip (development builds only)" button). To use a build without the gate, set `EXPO_PUBLIC_HELMET_CHECK=off`.

Model contract (edit `helmetConfig.ts` to match yours): TensorFlow Lite object detector, RGB input 320×320 (uint8 or float32), SSD-style post-processed outputs `[boxes, classes, scores, count]`, a class id for "helmet worn" and one for "head without helmet". Provide it either as `EXPO_PUBLIC_HELMET_MODEL_URL` (https or file URL) or bundle it (instructions in `helmetModelAsset.ts`; `.tflite` is already a Metro asset type). A YOLO-style model needs its own decoder next to `decodeSsd`.

**Needs a new native build** (`expo-camera`, `react-native-fast-tflite`, `react-native-nitro-modules`, camera permission text in `app.json`). Not run on a device: the camera screen, model loading and inference are untested. Thresholds (helmet 0.6, bare head 0.5) are starting points: tune them on real photos. This check can be fooled (a photo of a photo, a helmet on a stranger) and is a reminder, not a safety guarantee.

## 2. Filters, search and paging come from the data layer

The UI no longer filters anything. The Feed sends a query (`query`, `type`, `month`, `distance`, page) and shows what comes back.

- `database/repositories/ActivityQuery.ts`: SQL builder (all user text is a bound parameter; `%`, `_` and quotes are matched literally), `queryActivities` (page and total), `listActivityMonths`. Search covers title, place, notes **and the generated title** ("Afternoon Run") so unnamed activities are found too.
- `features/activities/services/ActivityFeedService.ts`: the interface the UI talks to. SQL implements it today; a server can implement `query` and `months` and be plugged in with `setActivityFeedService` with no UI change.
- Paging: 30 at a time, loads more near the end; typing is debounced 250 ms; late answers to an old query are ignored. The calendar and Records open activities through exact queries (`ids`, `localDate`) instead of the in-memory list, and streak/"first this week" lines use the full list of active days.
- 14 new database tests (types, months, distance edges, search incl. generated titles and wildcard/injection safety, paging, totals, exact lookups, completed-only).

## 3. Why taps felt late (fixed)

1. **The whole app re-rendered every second while recording.** `useAppInitialization` selected distance and elapsed time, so everything under `AppContent` re-rendered each second and each metre. It is now a store subscription, and the activity row is written every 10 s instead of every second.
2. **The Record screen and its map re-rendered every second** (time, speed, stops). Those numbers now live in a small child inside the stats sheet.
3. **The location dot's glide animation re-rendered the whole map about 20 times a second.** It now lives in its own tiny component.
4. **Feed:** fewer cards rendered at once (3 initial, small window) and 30-row pages instead of up to 200 rows.

Not measured on a device: these are the causes found by reading the code; please re-check taps on a real phone, especially while recording.

## 4. Maps on cards and the route on the detail page

- **Cards (Home and Feed):** the hidden snapshot map was unreliable and is gone. Each card now shows a real, non-interactive map framed on the whole route with the route drawn on it (Google lite mode on Android, normal MapKit on iOS), over a vector map that is never blank while it loads. The route is the stored whole-route preview. The map frame is computed to match the card's shape, so the route is never cropped (new tested helper `regionForAspect`).
- **Detail page:** the map opened on a world view and only tried to fit the route 150 ms after each redraw, and during the draw-in animation that timer kept being reset; on Android it also ran before the map was ready. It now opens already framed on the route and fits once the map reports ready (and again if the route is replaced). The parallax is turned off on Android, where moving a map view with a transform glitches.
- Activities saved before the stored previews existed get theirs from the background backfill at launch; until then their cards use the 20-point sample.
- Not verified on a device: lite-mode polylines and the new framing.

## Packages added

`expo-camera`, `expo-file-system`, `react-native-fast-tflite`, `react-native-nitro-modules`, `jpeg-js`, `buffer`. Native build required.
