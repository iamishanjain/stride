import React from 'react';
import { View } from 'react-native';
import MapView from 'react-native-maps';
import { Coordinate } from '../../tracking/types/tracking.types';
import { boundingRegion, fitProjector, Projector } from '../utils/projection';

export type BackdropResult = {
  /** Local file of the map image, or null when only the schematic fallback is available. */
  imageUri: string | null;
  /** Maps a coordinate to a point inside the backdrop (same units as the canvas). */
  project: Projector;
  /** Set when the native snapshot failed and the fallback is being used. */
  fallbackReason?: string;
};

type Props = { coordinates: Coordinate[]; width: number; height: number; dark: boolean; onReady: (result: BackdropResult) => void };

const DARK_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#1b1b1e' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8a8a92' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#1b1b1e' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2b2b2f' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0f1115' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
];

const PADDING = 48;
const TIMEOUT_MS = 9000;

/**
 * Renders a real map framed on the route, reads back where each coordinate landed
 * (`pointForCoordinate`), then freezes it into an image with `takeSnapshot`. The route itself is drawn
 * later as an SVG overlay at those points, so colour, thickness and visibility stay editable.
 * Anything that goes wrong (timeout, a point outside the view) falls back to a schematic backdrop.
 */
export function MapBackdrop({ coordinates, width, height, dark, onReady }: Props) {
  const map = React.useRef<MapView>(null);
  const done = React.useRef(false);
  const fitted = React.useRef(false);
  const region = React.useMemo(() => boundingRegion(coordinates), [coordinates]);

  const fallback = React.useCallback((reason: string) => {
    if (done.current) return;
    done.current = true;
    onReady({ imageUri: null, project: fitProjector(coordinates, width, height, { padding: PADDING }), fallbackReason: reason });
  }, [coordinates, width, height, onReady]);

  React.useEffect(() => {
    const timer = setTimeout(() => fallback('The map did not load in time.'), TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [fallback]);

  const capture = React.useCallback(async () => {
    const view = map.current;
    if (!view || done.current) return;
    try {
      const points = await Promise.all(coordinates.map((c) => view.pointForCoordinate(c)));
      const outside = points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < -width * 0.5 || p.x > width * 1.5 || p.y < -height * 0.5 || p.y > height * 1.5);
      if (outside) throw new Error('route does not fit the map view');
      const imageUri = await view.takeSnapshot({ width, height, format: 'png', result: 'file' });
      if (done.current) return;
      done.current = true;
      const lookup = new Map(coordinates.map((c, i) => [`${c.latitude},${c.longitude}`, points[i]]));
      const exact: Projector = (c) => lookup.get(`${c.latitude},${c.longitude}`) ?? { x: width / 2, y: height / 2 };
      onReady({ imageUri, project: exact });
    } catch (error: unknown) {
      fallback(error instanceof Error ? error.message : 'The map snapshot failed.');
    }
  }, [coordinates, width, height, onReady, fallback]);

  return (
    <View style={{ width, height }} pointerEvents="none">
      <MapView
        ref={map}
        style={{ width, height }}
        initialRegion={region}
        userInterfaceStyle={dark ? 'dark' : 'light'}
        customMapStyle={dark ? DARK_STYLE : undefined}
        toolbarEnabled={false}
        showsCompass={false}
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
        onMapLoaded={() => {
          if (fitted.current) return;
          fitted.current = true;
          map.current?.fitToCoordinates(coordinates, { edgePadding: { top: PADDING, right: PADDING, bottom: PADDING, left: PADDING }, animated: false });
        }}
        onRegionChangeComplete={() => {
          if (fitted.current) setTimeout(() => void capture(), 400);
        }}
      />
    </View>
  );
}
