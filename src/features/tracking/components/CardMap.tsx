import React from 'react';
import { Platform, View } from 'react-native';
import MapView, { MapStyleElement, Marker, Polyline } from 'react-native-maps';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Activity, Coordinate } from '../types/tracking.types';
import { getActivityType } from '../config/activityTypes';
import { colorRouteBySpeed } from '../services/RouteColoring';
import { nativeMapProps } from '../../share/config/mapStyles';
import { regionForAspect } from '../../share/utils/projection';
import { RouteThumbnail } from '../../../ui/RouteThumbnail';
import { Icon } from '../../../ui/Icon';
import { useReducedMotion } from '../../../ui/motion';
import { createStyles, useTheme } from '../../../ui/theme';

export const CARD_MAP_ASPECT = 0.625; // 16:10 (height / width)
/** Routes are drawn in once per session; scrolling back to a card shows it already drawn. */
const drawn = new Set<string>();

const useStyles = createStyles((palette) => ({
  box: { backgroundColor: palette.surfaceMuted, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  fill: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
  center: { alignItems: 'center', justifyContent: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: '#FFFFFF' },
}));

type Props = { activity: Pick<Activity, 'id' | 'points' | 'sportType'>; width: number };

/**
 * The card's map: a real, non-interactive map framed on the whole route with the route drawn on it. On Android it uses
 * Google's lite mode (a static bitmap, cheap in a list); iOS draws a normal MapKit view. A soft vector map with the
 * route sits underneath, so the card is never blank while the map loads, on web, or if it fails.
 */
export function CardMap({ activity, width }: Props) {
  const styles = useStyles();
  const { palette, isDark } = useTheme();
  const reduce = useReducedMotion();
  const height = Math.round(width * CARD_MAP_ASPECT);
  const points = activity.points;
  const type = getActivityType(activity.sportType);
  const coordinates = React.useMemo<Coordinate[]>(() => points.map((p) => ({ latitude: p.latitude, longitude: p.longitude })), [points]);
  const hasRoute = coordinates.length >= 2;
  const region = React.useMemo(() => (hasRoute && width > 0 ? regionForAspect(coordinates, 1 / CARD_MAP_ASPECT, 0.22) : null), [hasRoute, coordinates, width]);
  const native = nativeMapProps(isDark ? 'dark' : 'light', Platform.OS === 'ios' ? 'ios' : 'android');

  const segments = React.useMemo(() => {
    if (type.speedColoredRoute) return colorRouteBySpeed(points).map((s) => ({ coordinates: s.coordinates, color: s.color }));
    const bySegment = new Map<number, Coordinate[]>();
    points.forEach((p) => (bySegment.get(p.segmentNumber ?? 0) ?? bySegment.set(p.segmentNumber ?? 0, []).get(p.segmentNumber ?? 0)!).push({ latitude: p.latitude, longitude: p.longitude }));
    return [...bySegment.values()].filter((s) => s.length > 1).map((c) => ({ coordinates: c, color: palette.accent }));
  }, [points, type.speedColoredRoute, palette.accent]);

  const firstDraw = !drawn.has(activity.id);
  React.useEffect(() => { drawn.add(activity.id); }, [activity.id]);

  const [ready, setReady] = React.useState(false);
  const fade = useSharedValue(0);
  React.useEffect(() => { fade.set(ready ? withTiming(1, { duration: reduce ? 0 : 400 }) : 0); }, [ready, reduce, fade]);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.get() }));

  return (
    <View style={[styles.box, { width, height }]}>
      <LinearGradient colors={[palette.mapBackground, palette.mapPark]} style={styles.fill} />
      <View style={[styles.fill, styles.center]}>
        {hasRoute
          ? <RouteThumbnail points={points} width={width} height={height} color={palette.accent} strokeWidth={4} padding={28} animate={firstDraw && !ready} />
          : <Icon name="map" size={26} color={palette.textMuted} />}
      </View>
      {Platform.OS !== 'web' && region && (
        <Animated.View style={[styles.fill, fadeStyle]} pointerEvents="none">
          <MapView
            style={{ width, height }}
            initialRegion={region}
            liteMode
            mapType={native.mapType}
            userInterfaceStyle={native.userInterfaceStyle}
            customMapStyle={native.customMapStyle as MapStyleElement[] | undefined}
            scrollEnabled={false}
            zoomEnabled={false}
            rotateEnabled={false}
            pitchEnabled={false}
            toolbarEnabled={false}
            showsCompass={false}
            showsUserLocation={false}
            onMapReady={() => setReady(true)}
          >
            {segments.map((segment, i) => (
              <Polyline key={i} coordinates={segment.coordinates} strokeColor={segment.color} strokeWidth={4} lineCap="round" lineJoin="round" />
            ))}
            <Marker coordinate={coordinates[0]} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}><View style={[styles.dot, { backgroundColor: '#FFFFFF', borderColor: palette.accent }]} /></Marker>
            <Marker coordinate={coordinates[coordinates.length - 1]} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}><View style={[styles.dot, { backgroundColor: palette.accent }]} /></Marker>
          </MapView>
        </Animated.View>
      )}
    </View>
  );
}
