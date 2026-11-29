import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import MapView, { Circle, Marker, Polyline, Region, MapType } from 'react-native-maps';
import Svg, { Circle as SvgCircle, Path } from 'react-native-svg';
import { Coordinate, GPSPoint } from '../types/tracking.types';
import { createStyles, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { colorRouteBySpeed } from '../services/RouteColoring';
import { useReducedMotion } from '../../../ui/motion';
import { useTrackingStore } from '../state/trackingStore';
import { getActivityType } from '../config/activityTypes';
import { accuracyRadius, markerRotation } from '../services/MapCamera';
import { regionForAspect } from '../../share/utils/projection';
import { useLiveCamera, useSmoothedCoordinate } from '../hooks/useLiveCamera';
import { LiveMapOverlay } from './LiveMapOverlay';

type Props = {
  points: GPSPoint[];
  currentLocation: Coordinate | null;
  finished: boolean;
  /** Draw the route as a slow → fast gradient (rides) instead of one colour. */
  colorBySpeed?: boolean;
  /** Animate the route being drawn from start to finish (activity detail). */
  drawIn?: boolean;
  /**
   * Live mode (Map tab, Record): open on the user, follow them, show the accuracy circle and heading, and explain
   * missing location permission. Leave off for finished routes, which fit the route instead.
   */
  live?: boolean;
  /** Space at the bottom that overlays cover (a sheet), so map buttons stay visible. */
  bottomInset?: number;
  /** Show the Map / Satellite / Terrain switcher. */
  showMapTypeControl?: boolean;
};

const FALLBACK_REGION: Region = {
  latitude: 20,
  longitude: 0,
  latitudeDelta: 80,
  longitudeDelta: 80,
};

export function TrackingMap({ points, currentLocation, finished, colorBySpeed = false, drawIn = false, live = false, bottomInset, showMapTypeControl = true }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const map = useRef<MapView>(null);
  const [mapType, setMapType] = useState<MapType>('standard');
  const locationStatus = useTrackingStore((state) => state.locationStatus);
  const sportType = useTrackingStore((state) => state.sportType);
  const speedMps = useTrackingStore((state) => state.currentSpeedMps);
  const accuracyM = useTrackingStore((state) => state.accuracy);
  const camera = useLiveCamera({ map, enabled: live && !finished, location: (currentLocation as GPSPoint | null), speedMps, zoom: getActivityType(sportType).mapZoom });
  const rotation = markerRotation((currentLocation as GPSPoint | null)?.heading, speedMps);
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
  const coordinates = React.useMemo(() => points.map(({ latitude, longitude }) => ({ latitude, longitude })), [points]);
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

  // Non-live maps keep the previous behaviour: glide to the latest position.
  useEffect(() => {
    if (live || !currentLocation || finished) return;
    map.current?.animateToRegion({ ...currentLocation, latitudeDelta: 0.006, longitudeDelta: 0.006 }, 500);
  }, [live, currentLocation, finished]);

  // The first render of a live map opens where the user already is, not on the world view.
  const initialRegion = React.useMemo<Region>(
    () => {
      if (live && currentLocation) return { latitude: currentLocation.latitude, longitude: currentLocation.longitude, latitudeDelta: 0.01, longitudeDelta: 0.01 };
      // A finished route opens already framed on the route instead of the world view.
      if (!live && coordinates.length >= 2) return regionForAspect(coordinates, 1.3, 0.15);
      return FALLBACK_REGION;
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Frame the whole route once the map can accept camera commands (and again if the route is replaced, e.g. when the
  // full recording loads after a preview). Calling this before the map is ready is silently ignored on Android.
  const [mapReady, setMapReady] = useState(false);
  useEffect(() => {
    if (!mapReady || !finished || coordinates.length < 2) return;
    map.current?.fitToCoordinates(coordinates, { edgePadding: { top: 44, right: 44, bottom: 44, left: 44 }, animated: false });
  }, [mapReady, coordinates, finished]);

  return (
    <View style={styles.container}>
      <MapView
        ref={map}
        style={styles.map}
        initialRegion={initialRegion}
        mapType={mapType}
        showsUserLocation={!live && Boolean(currentLocation)}
        showsMyLocationButton={false}
        onMapReady={() => setMapReady(true)}
        showsCompass={false}
        onPanDrag={live ? camera.userMoved : undefined}
        onRegionChangeComplete={live ? (_region, details) => { if (details?.isGesture) camera.userMoved(); } : undefined}
      >
        {colorBySpeed
          ? coloredSegments.map((segment, index) => (
            <Polyline key={`speed-${index}`} coordinates={segment.coordinates} strokeColor={segment.color} strokeWidth={6} lineCap="round" lineJoin="round" />
          ))
          : routeSegments.map((segment, index) => (
            <Polyline key={index} coordinates={segment} strokeColor={palette.accentStrong} strokeWidth={6} />
          ))}
        {currentLocation && (
          <LocationMarker live={live} location={currentLocation} accuracy={accuracyM} rotation={rotation} accent={palette.accent} dotStyles={styles} />
        )}
        {coordinates[0] && <Marker coordinate={coordinates[0]} pinColor={palette.accentStrong} title="Start" />}
        {finished && coordinates.length > 1 && <Marker coordinate={coordinates[coordinates.length - 1]} pinColor={palette.coral} title="Finish" />}
      </MapView>
      {live && (
        <LiveMapOverlay
          status={locationStatus}
          hasLocation={currentLocation != null}
          following={camera.follow !== 'free'}
          headingUp={camera.headingUp}
          onRecenter={camera.recenter}
          onToggleHeading={camera.toggleHeading}
          bottomInset={bottomInset}
        />
      )}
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

type MarkerProps = {
  live: boolean;
  location: Coordinate;
  accuracy: number | null;
  rotation: number | null;
  accent: string;
  dotStyles: { locationMarker: object; locationPulse: object; locationDot: object };
};

/**
 * The position dot. It owns the glide animation (about 20 state updates a second after each fix), so only this small
 * component re-renders while it moves, not the whole map with its route.
 */
function LocationMarker({ live, location, accuracy, rotation, accent, dotStyles }: MarkerProps) {
  const smoothed = useSmoothedCoordinate(live ? location : null);
  const position = live && smoothed ? smoothed : location;
  return (
    <>
      {live && smoothed && <Circle center={smoothed} radius={accuracyRadius(accuracy)} strokeWidth={1} strokeColor={`${accent}55`} fillColor={`${accent}22`} />}
      <Marker coordinate={position} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false} flat rotation={live ? rotation ?? 0 : 0}>
        {live ? (
          <Svg width={56} height={56} viewBox="0 0 56 56">
            {rotation != null && <Path d="M28 2 L40 24 Q28 18 16 24 Z" fill={accent} opacity={0.35} />}
            <SvgCircle cx={28} cy={28} r={11} fill="#FFFFFF" />
            <SvgCircle cx={28} cy={28} r={8} fill={accent} />
          </Svg>
        ) : (
          <View style={dotStyles.locationMarker}>
            <View style={dotStyles.locationPulse} />
            <View style={dotStyles.locationDot} />
          </View>
        )}
      </Marker>
    </>
  );
}
