# Activity cards and achievements (Workstream 6)

## The card (Home and Feed)

Header (photo, name, "Yesterday at 7:42 AM", type icon and place) → title → Distance, Pace or Avg speed, Achievements (medals and count) → highlight banner for the best achievement → large 16:10 map with the route → friendly line → like, notes, share.

- **Place:** the first GPS point is reverse-geocoded to "City, Region", one request at a time with a 1.5 s gap, cached in memory and stored on the activity (`place_name`; empty string = tried, found nothing). Never blocks rendering and is never run for the whole history, only for cards that are mounted.
- **Map:** one hidden `MapView` (`MapSnapshotHost`) produces snapshots one at a time; results are cached by activity, style and point count (memory and persisted, re-checked with `Image.getSize`). The route is drawn as SVG from the positions the map reported. Until a snapshot exists (and always on web) a soft vector map with the route is shown. No live map per card.
- **Route preview:** each activity stores a simplified whole route (about 150 points) so cards draw the full route instead of the old 20-point sample, and the feed query no longer runs one extra query per row.
- **Likes and notes** are stored on the device only (`liked`, `activity_comments`). Long-press a note to delete.
- **Friendly line:** chosen by what is true (record, streak that day, first of the week), varied per activity, never the same line on consecutive cards.
- **Motion:** staggered entrance, map fades in, route draws once, distance counts up once, banner slides in, like pops with a haptic. Everything respects reduced motion and settles after the first showing.

## Achievements engine (`src/features/achievements/`)

Pure and tested. For each type: runs get fastest 1, 5 and 10 km, longest run and biggest climb; rides get top speed, longest ride and biggest climb. Everything has a "first" and streak milestones (3, 7, 30 days; any activity type counts, awarded once to the first activity of the day that reached it).

- Fastest windows are the best continuous distance inside one segment (pauses never join), with interpolated edges.
- A record must beat **every earlier** activity of the same type, ties do not count, and it needs an earlier value to beat (the first run earns only "first"). Tiny values (longest under 1 km, climb under 10 m, top speed under 3 m/s) are ignored. Runs and rides never share records.
- Achievements are **rebuilt from stored metrics in date order** after every save, delete and backfill, so the result never depends on save order. Migration 005 adds the stored metrics, the achievements table and comments. Existing activities are backfilled in the background at launch (`metrics_version`), idempotently.
- **Records screen:** Profile → Personal records lists each type's bests with the date; tapping opens the activity.

## Tests

Window maths (exact constant speed, variable pace, pauses, laps), the timeline (ties, ordering, deletion, types, streaks), banner wording, prompts, place formatting, feed contexts, relative dates, record formatting, migration 005 on a v4 database, saving, backfill, deletion, personal bests, likes and notes. Visual check: `screenshots/after/*-activity-cards.png` (development-only `?cardsPreview=1` web harness with sample data).

## No new packages. No native rebuild needed.

## Not verified

- **Nothing here ran on a device.** The map snapshot host (offscreen at near-zero opacity), `pointForCoordinate` alignment, and snapshot persistence are untested on iOS and Android; the vector map is the fallback if they fail. Reverse geocoding on Android needs Google services and may return nothing.
- The web build cannot open the database, so the real data path (likes, notes, records) was verified through tests rather than screenshots.
- Weekly goals ("keep your streak" style lines that mention goals) arrive with Workstream 8. Place names and medals are shown for the feed list only, not on the detail page.
