# Share Studio (Workstream 4)

Open it from the share icon or the Share button on an activity. Code: `src/features/share/`.

## What it does

- **Canvas ratios:** 9:16 (default), 4:5, 1:1. Exported at 1080 px wide.
- **Templates:** Map, Route only (transparent PNG), My photo (library or camera, pan and pinch to crop, optional shade), Stats card.
- **Overlays on any template:** route, stats, title, date, elevation, Stride mark, each toggleable. Stat sets are chosen by the activity type's primary metric: runs get Distance · Time · Pace or Distance · Time · Elevation, rides get Distance · Time · Speed or Distance · Avg · Max speed. Ride routes are speed-coloured.
- **Customisation:** text colour, route colour (plus "by speed" for rides) and weight, map light/dark, photo shade. On Route only, Photo and Stats the stats block and the route can be dragged and pinch-scaled; Reset layout undoes it. On the Map template the route is fixed so it stays aligned with the map.
- **Output:** `react-native-view-shot` PNG, then `expo-sharing` (system sheet) or `expo-media-library` (write-only photo access, success toast, inline recovery with Open Settings if denied).

## How the map template works

`MapBackdrop` renders a real `MapView` framed on the route, asks the map where each route point landed (`pointForCoordinate`), then freezes the view with `takeSnapshot`. The route is then drawn as an SVG at those points, so it can be recoloured without re-snapshotting. If the map times out (9 s) or any point lands outside the view, the studio falls back to a schematic backdrop and says so. Web uses the schematic backdrop.

## Edge cases

| Case | Behaviour |
|---|---|
| No GPS route (< 2 points) | Map and Route only are disabled with the reason; the studio opens on Stats card |
| Very long routes | Douglas–Peucker simplification to at most 400 points before drawing (60 000-point input tested) |
| Huge photos | Resized to 2048 px on the long edge before compositing |
| Camera permission denied | Inline message; Open Settings when the OS will not ask again |
| Photo library | Uses the system picker, which needs no permission |
| Save permission denied | Inline message; Open Settings when the OS will not ask again |
| Web | Share and Save download the PNG; no camera button |

## Tests

`simplify` (corners, wobble, segments, 60 000 points), `projection` (fit, aspect, insets), `layout` (ride vs run stat sets, ratios, availability). Everything visual was checked through screenshots only (`screenshots/after/*-share-*.png`, produced with the dev-only `?sharePreview=run|ride|empty` web harness).

## Packages (all run in Expo Go except where noted)

`expo-image-picker`, `expo-sharing`, `expo-media-library`, `react-native-view-shot`, `expo-image-manipulator`. Plugin permission strings were added to `app.json`, so **any build that includes them must be a new native build** (EAS or `expo run`); an already-installed dev build will not have the new Info.plist and Android manifest entries. Expo Go on Android cannot grant full media-library access, so test saving on a development build.

## Not verified

- **Nothing here ran on a device.** In particular the native map snapshot and the `pointForCoordinate` alignment (Android and iOS may report points in different units, which is why a sanity check falls back to the schematic), `view-shot` of the composed canvas, transparent PNG output, the share sheet, saving to the gallery, camera and picker flows, and gesture feel.
- **Photo crop** is a pan/pinch on the canvas, not a separate crop screen; the export is what you see.
- **Walk and other activity types** still do not exist.
