# More maps in the Share Studio (Workstream 7)

## Map styles (data-driven)

`src/features/share/config/mapStyles.ts`: one entry per style, JSON styles in their own files under `config/mapStyleJson/`. Light, Dark, Satellite, Hybrid, Terrain, Minimal (flat, no labels) and Orange (everything tinted toward the accent). Each entry says which native map type to use on each platform, the iOS light or dark chrome, the Android JSON, the thumbnail and fallback palette, whether the map is dark (text and route colours follow it) and a route colour hint. A thumbnail strip above the preview switches style; thumbnails show a real snapshot of this activity once one exists, otherwise the style's palette.

- iOS: `mapType` and `userInterfaceStyle` (Minimal and Orange use `mutedStandard`; Terrain falls back to standard because iOS has no terrain).
- Android: `mapType` plus `customMapStyle` JSON. Google ignores custom JSON for satellite, hybrid and terrain, and the code only passes it for standard maps.

## Layouts (data-driven)

`utils/templates.ts` is a registry; the canvas reads it and never branches on a template id. Eight layouts: Map (full-bleed), Map card (map in a rounded card over an orange gradient, text above), Elevation (map plus a panel with stats and an elevation profile), Splits (map plus a panel with per-kilometre bars, fastest highlighted, speed for rides), Poster (paper background, large route, title and stats), Route only (transparent PNG), My photo, Stats card.

## Lines and markers

Solid or neon glow; route colour white, black, orange or speed-coloured (rides). Start and finish as dots, flags or none. Optional kilometre labels with that kilometre's pace or speed, positioned along the route exactly where each split ends (pauses never move a marker).

## Frame the map

Adjust map shows a live, draggable map; Done re-snapshots at your frame, Fit route resets. The route stays aligned because the map reports where each point landed. A user frame may place the route partly outside the picture, so the "route must fit the view" sanity check only applies to the automatic frame.

## Performance and failure

- Snapshots are cached in memory (24 entries, least-recently-used) by activity, style, size and frame (`utils/snapshotCache.ts`); switching back to a style you already viewed is instant.
- If a snapshot times out (9 s) or a point lands outside the view, the studio falls back to a schematic map tinted like the chosen style and says so. Web always uses the schematic.
- Nothing runs on the UI thread except the map itself; snapshotting is asynchronous and the loading state is shown.

## Tests

Style registry (per-platform map props, unique ids), template registry (rects stay inside the canvas, panels sit under their map, availability without a route), kilometre markers (distance along the route, pace vs speed, pauses, thinning), snapshot keys and LRU. 12 new tests, 205 in total. Screenshots: `screenshots/after/*-share-*.png` (every layout, every style, neon with flags and labels) in light and dark.

## No new packages. No native rebuild needed.

## Not verified

- **Nothing here ran on a device.** The screenshots come from the web build, which uses the schematic map: the real styled maps (Android JSON, iOS muted types), snapshot capture, `pointForCoordinate` alignment, and the interactive frame are untested on iOS and Android.
- Style JSON values are written from Google's styling reference, not tuned against real map output. Expect to adjust colours.
- Thumbnails only show a real snapshot for styles you have already viewed; generating all seven in the background was left out to avoid seven map loads when the studio opens.
- The elevation strip needs altitude data; without it the panel shows the stats only.
