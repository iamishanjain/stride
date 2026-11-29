# Maps open on you (Workstream 5)

## Behaviour

- **Fast first view:** a live map opens on a recent last-known fix (under 5 minutes, within 200 m), else on the position cached from last session (city-level zoom), then the precise fix replaces it. A "Locating you…" pill shows until the first fix.
- **Follow mode:** the map follows you. Touching it (pan or pinch) stops following and shows a recenter button; recenter flies back. A new fix never takes control back from you.
- **Location dot:** custom marker with an accuracy circle, a direction cone when moving (heading ignored below 1 m/s), gliding between fixes. A compass button toggles heading-up.
- **Zoom:** street level. For rides it widens with speed (`mapZoom` in `activityTypes.ts`).
- **Permissions:** an explainer card before the OS prompt, then a card for denied, blocked (Open Settings) and location-services-off. Returning from Settings refreshes the state. Starting a recording asks first instead of starting a run that records nothing.
- **Battery:** GPS is watched only while a map screen is mounted (`useLocationConsumer`) or an activity is recording/paused/finishing. Applies to the Map tab and Record. Detail and Share Studio maps still fit the route.

## Code

| Piece | File |
|---|---|
| Pure rules: stale-fix, speed zoom, follow state machine, camera jitter, heading, accuracy radius, permission mapping | `tracking/services/MapCamera.ts` (13 tests) |
| Permission refresh/request, cached last position | `tracking/services/LocationAccess.ts` |
| Camera driver and marker smoothing | `tracking/hooks/useLiveCamera.ts` |
| Consumer count and OS sync | `tracking/hooks/useLocationConsumer.ts` |
| Overlay: pill, permission cards, recenter, heading | `tracking/components/LiveMapOverlay.tsx` |
| Live mode | `TrackingMap` `live` prop (web: overlay only) |

No new packages, no native rebuild needed.

## Not verified

- **Not run on a device.** `onRegionChangeComplete`'s `isGesture`, `animateCamera` heading, `flat` marker rotation, and accuracy circles are written from the `react-native-maps` types and are untested on iOS and Android.
- **Marker glide** is JS-driven (about 20 updates a second for 0.7 s per fix), not a native animation.
- **Heading-up** disables speed-based zoom while active, because camera animation keeps the current zoom.
- Web shows the dot and permission cards but has no follow or recenter (the web map is schematic).
