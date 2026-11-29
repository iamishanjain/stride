import React from 'react';
import { Platform, View } from 'react-native';
import MapView, { MapStyleElement, Region } from 'react-native-maps';
import { Coordinate } from '../../tracking/types/tracking.types';
import { MapStyleId, nativeMapProps } from '../config/mapStyles';
import { boundingRegion, fitProjector, Projector } from '../utils/projection';
import { CachedBackdrop, getCachedBackdrop, putCachedBackdrop, snapshotKey } from '../utils/snapshotCache';

export type BackdropResult = {
  /** Local file of the map image, or null when only the schematic fallback is available. */
  imageUri: string | null;
  /** Maps a coordinate to a point inside the backdrop (same units as the canvas). */
  project: Projector;
  /** The map frame behind the picture (what "Adjust map" starts from). */
  region?: Region;
  /** Set when the native snapshot failed and the fallback is being used. */
  fallbackReason?: string;
};

type Props = {
  activityId: string;
  coordinates: Coordinate[];
  width: number;
  height: number;
  styleId: MapStyleId;
  /** A user-chosen frame; omit to fit the route. */
  region?: Region | null;
  /** Live, draggable map for framing. Reports the frame; takes no snapshot. */
  interactive?: boolean;
  onRegionChange?: (region: Region) => void;
  onReady: (result: BackdropResult) => void;
};

const PADDING = 48;
const TIMEOUT_MS = 9000;

function projectorFrom(cached: CachedBackdrop, width: number, height: number): Projector {
  return (c) => {
    const f = cached.fractions[`${c.latitude},${c.longitude}`];
    return f ? { x: f[0] * width, y: f[1] * height } : { x: width / 2, y: height / 2 };
  };
}

/**
 * Renders a real map in the chosen style, frames it on the route (or on the user's own frame), reads back where
 * each route point landed (`pointForCoordinate`), then freezes it into an image (`takeSnapshot`). The route is drawn
 * later as an SVG at those points, so colour, thickness and markers stay editable. Results are cached per
 * activity, style, size and frame. Anything that goes wrong falls back to a schematic backdrop.
 */
export function MapBackdrop({ activityId, coordinates, width, height, styleId, region, interactive = false, onRegionChange, onReady }: Props) {
  const map = React.useRef<MapView>(null);
  const done = React.useRef(false);
  const fitted = React.useRef(false);
  const key = snapshotKey({ activityId, styleId, width, height, region });
  const cached = interactive ? null : getCachedBackdrop(key);
  const initial = React.useMemo<Region>(() => region ?? boundingRegion(coordinates), [region, coordinates]);
  const platform = Platform.OS === 'ios' ? 'ios' : 'android';
  const native = nativeMapProps(styleId, platform);

  React.useEffect(() => {
    if (cached) onReady({ imageUri: cached.imageUri, project: projectorFrom(cached, width, height) });
    // A cache hit replays once per key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const fallback = React.useCallback((reason: string) => {
    if (done.current) return;
    done.current = true;
    onReady({ imageUri: null, project: fitProjector(coordinates, width, height, { padding: PADDING }), fallbackReason: reason });
  }, [coordinates, width, height, onReady]);

  React.useEffect(() => {
    if (cached || interactive) return;
    const timer = setTimeout(() => fallback('The map did not load in time.'), TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [fallback, cached, interactive]);

  const capture = React.useCallback(async () => {
    const view = map.current;
    if (!view || done.current) return;
    try {
      const points = await Promise.all(coordinates.map((c) => view.pointForCoordinate(c)));
      // With a user-chosen frame the route may legitimately run off the picture; only reject nonsense values.
      const outside = points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y)
        || (!region && (p.x < -width * 0.5 || p.x > width * 1.5 || p.y < -height * 0.5 || p.y > height * 1.5)));
      if (outside) throw new Error('route does not fit the map view');
      const imageUri = await view.takeSnapshot({ width, height, format: 'png', result: 'file' });
      if (done.current) return;
      done.current = true;
      const fractions: CachedBackdrop['fractions'] = {};
      coordinates.forEach((c, i) => { fractions[`${c.latitude},${c.longitude}`] = [points[i].x / width, points[i].y / height]; });
      const entry = { imageUri, fractions };
      putCachedBackdrop(key, entry);
      onReady({ imageUri, project: projectorFrom(entry, width, height), region: initial });
    } catch (error: unknown) {
      fallback(error instanceof Error ? error.message : 'The map snapshot failed.');
    }
  }, [coordinates, width, height, region, key, initial, onReady, fallback]);

  if (cached) return null;

  return (
    <View style={{ width, height }} pointerEvents={interactive ? 'auto' : 'none'}>
      <MapView
        ref={map}
        style={{ width, height }}
        initialRegion={initial}
        mapType={native.mapType}
        userInterfaceStyle={native.userInterfaceStyle}
        customMapStyle={native.customMapStyle as MapStyleElement[] | undefined}
        toolbarEnabled={false}
        showsCompass={false}
        scrollEnabled={interactive}
        zoomEnabled={interactive}
        rotateEnabled={false}
        pitchEnabled={false}
        onMapLoaded={() => {
          if (fitted.current) return;
          fitted.current = true;
          // A user frame is already the initial region; otherwise fit the route.
          if (!region && !interactive) map.current?.fitToCoordinates(coordinates, { edgePadding: { top: PADDING, right: PADDING, bottom: PADDING, left: PADDING }, animated: false });
        }}
        onRegionChangeComplete={(next) => {
          if (interactive) return onRegionChange?.(next);
          if (fitted.current) setTimeout(() => void capture(), 400);
        }}
      />
    </View>
  );
}
