import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import MapView, { Marker, Polyline, Region, MapType } from 'react-native-maps';
import { Coordinate, GPSPoint } from '../types/tracking.types';
import { createStyles, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { colorRouteBySpeed } from '../services/RouteColoring';
import { useReducedMotion } from '../../../ui/motion';

type Props = {
  points: GPSPoint[];
  currentLocation: Coordinate | null;
  finished: boolean;
  /** Draw the route as a slow → fast gradient (rides) instead of one colour. */
  colorBySpeed?: boolean;
  /** Animate the route being drawn from start to finish (activity detail). */
  drawIn?: boolean;
  /** Show the Map / Satellite / Terrain switcher. */
  showMapTypeControl?: boolean;
};

const FALLBACK_REGION: Region = {
  latitude: 20,
  longitude: 0,
  latitudeDelta: 80,
  longitudeDelta: 80,
};

export function TrackingMap({ points, currentLocation, finished, colorBySpeed = false, drawIn = false, showMapTypeControl = true }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const map = useRef<MapView>(null);
  const [mapType, setMapType] = useState<MapType>('standard');
  const reduce = useReducedMotion();
  const total = points.length;
  const animating = drawIn && !reduce && total >= 2;
  const [revealed, setRevealed] = useState(0);

  // Draw-in: reveal the route over ~1.2 s. react-native-maps cannot animate a polyline on the UI thread,
  // so this steps a point count at ~30 fps for that one second, then stops.
  useEffect(() => {
    if (!animating) return;
    const duration = 1200;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const t = Math.min(1, (Date.now() - startedAt) / duration);
      setRevealed(Math.max(2, Math.round((1 - Math.pow(1 - t, 3)) * total)));
      if (t >= 1) clearInterval(timer);
    }, 33);
    return () => clearInterval(timer);
  }, [animating, total]);

  const visible = animating ? Math.min(revealed, total) : total;
  const drawn = visible >= total ? points : points.slice(0, visible);
  const coordinates = points.map(({ latitude, longitude }) => ({ latitude, longitude }));
  const routeSegments = React.useMemo(() => {
    const segments = new Map<number, Coordinate[]>();
    drawn.forEach((point) => {
      const segmentNumber = 'segmentNumber' in point ? Number(point.segmentNumber ?? 0) : 0;
      const segment = segments.get(segmentNumber) ?? [];
      segment.push({ latitude: point.latitude, longitude: point.longitude });
      segments.set(segmentNumber, segment);
    });
    return Array.from(segments.entries())
      .sort(([left], [right]) => left - right)
      .map(([, segment]) => segment)
      .filter((segment) => segment.length > 1);
  }, [drawn]);

  const coloredSegments = React.useMemo(() => (colorBySpeed ? colorRouteBySpeed(drawn) : []), [colorBySpeed, drawn]);

  useEffect(() => {
    if (!currentLocation || finished) return;
    map.current?.animateToRegion({ ...currentLocation, latitudeDelta: 0.006, longitudeDelta: 0.006 }, 500);
  }, [currentLocation, finished]);

  useEffect(() => {
    if (!finished || coordinates.length < 2) return;
    const timer = setTimeout(() => {
      map.current?.fitToCoordinates(coordinates, {
        edgePadding: { top: 44, right: 44, bottom: 44, left: 44 },
        animated: true,
      });
    }, 150);
    return () => clearTimeout(timer);
  }, [coordinates, finished]);

  return (
    <View style={styles.container}>
      <MapView
        ref={map}
        style={styles.map}
        initialRegion={FALLBACK_REGION}
        mapType={mapType}
        showsUserLocation={Boolean(currentLocation)}
      >
        {colorBySpeed
          ? coloredSegments.map((segment, index) => (
            <Polyline key={`speed-${index}`} coordinates={segment.coordinates} strokeColor={segment.color} strokeWidth={6} lineCap="round" lineJoin="round" />
          ))
          : routeSegments.map((segment, index) => (
            <Polyline key={index} coordinates={segment} strokeColor={palette.accentStrong} strokeWidth={6} />
          ))}
        {currentLocation && (
          <Marker coordinate={currentLocation} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
            <View style={styles.locationMarker}>
              <View style={styles.locationPulse} />
              <View style={styles.locationDot} />
            </View>
          </Marker>
        )}
        {coordinates[0] && <Marker coordinate={coordinates[0]} pinColor={palette.accentStrong} title="Start" />}
        {finished && coordinates.length > 1 && <Marker coordinate={coordinates[coordinates.length - 1]} pinColor={palette.coral} title="Finish" />}
      </MapView>
      {showMapTypeControl && <View style={styles.mapTypeControl} accessibilityRole="radiogroup" accessibilityLabel="Map type">
        {([
          ['standard', 'Map'],
          ['satellite', 'Satellite'],
          ['terrain', 'Terrain'],
        ] as const).map(([type, label]) => (
          <Pressable
            key={type}
            accessibilityRole="radio"
            accessibilityState={{ selected: mapType === type }}
            onPress={() => setMapType(type)}
            style={[styles.mapTypeButton, mapType === type && styles.mapTypeButtonActive]}
          >
            <Text style={[styles.mapTypeText, mapType === type && styles.mapTypeTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>}
    </View>
  );
}

const useStyles = createStyles((palette) => ({
  container: { flex: 1, overflow: 'hidden', borderRadius: 24 },
  map: { flex: 1 },
  locationMarker: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  locationPulse: { position: 'absolute', width: 28, height: 28, borderRadius: 14, backgroundColor: palette.accent, opacity: 0.35 },
  locationDot: { width: 16, height: 16, borderRadius: 8, backgroundColor: palette.accent, borderWidth: 3, borderColor: palette.surface },
  mapTypeControl: { position: 'absolute', top: 12, right: 12, flexDirection: 'row', borderRadius: 18, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, padding: 3, shadowColor: palette.text, shadowOpacity: 0.12, shadowRadius: 8, elevation: 4 },
  mapTypeButton: { height: 32, paddingHorizontal: 10, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  mapTypeButtonActive: { backgroundColor: palette.accent },
  mapTypeText: { color: palette.textMuted, fontSize: 12, fontWeight: '700' },
  mapTypeTextActive: { color: palette.surface, fontWeight: '800' },
}));
