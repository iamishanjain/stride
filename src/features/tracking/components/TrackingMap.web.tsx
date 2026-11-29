import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { Coordinate, GPSPoint } from '../types/tracking.types';
import { useTrackingStore } from '../state/trackingStore';
import { LiveMapOverlay } from './LiveMapOverlay';
import { createStyles, useTheme, radii } from '../../../ui/theme';
import { Text } from '../../../ui/Text';

type Props = {
  points: GPSPoint[];
  currentLocation: Coordinate | null;
  finished: boolean;
  colorBySpeed?: boolean;
  drawIn?: boolean;
  live?: boolean;
  bottomInset?: number;
  showMapTypeControl?: boolean;
};

type MapType = 'standard' | 'satellite' | 'terrain';

const mapTypes: [MapType, string][] = [
  ['standard', 'Map'],
  ['satellite', 'Satellite'],
  ['terrain', 'Terrain'],
];

export function TrackingMap({ points, currentLocation, finished, live = false, showMapTypeControl = true }: Props) {
  const locationStatus = useTrackingStore((state) => state.locationStatus);
  const styles = useStyles();
  const { palette } = useTheme();
  const [mapType, setMapType] = useState<MapType>('standard');
  const route = useMemo(() => {
    if (points.length < 2) return '';
    const longitudes = points.map((point) => point.longitude);
    const latitudes = points.map((point) => point.latitude);
    const minLongitude = Math.min(...longitudes);
    const maxLongitude = Math.max(...longitudes);
    const minLatitude = Math.min(...latitudes);
    const maxLatitude = Math.max(...latitudes);
    const longitudeRange = Math.max(maxLongitude - minLongitude, 0.0001);
    const latitudeRange = Math.max(maxLatitude - minLatitude, 0.0001);
    return points
      .map((point) => {
        const x = 20 + ((point.longitude - minLongitude) / longitudeRange) * 360;
        const y = 20 + ((maxLatitude - point.latitude) / latitudeRange) * 200;
        return `${x},${y}`;
      })
      .join(' ');
  }, [points]);

  return (
    <View style={styles.container} testID="tracking-map">
      <View style={[styles.mapSurface, mapType === 'satellite' && styles.satelliteSurface, mapType === 'terrain' && styles.terrainSurface]}>
        <View style={styles.park} />
        <View style={styles.parkSecondary} />
        <View style={styles.roadHorizontal} />
        <View style={styles.roadVertical} />
        <View style={styles.roadDiagonal} />
        <View style={styles.minorRoad} />
        <Text style={styles.mapLabel}>ROUTE MAP</Text>
        <Svg style={styles.route} viewBox="0 0 400 240" preserveAspectRatio="none">
          {route ? <Polyline points={route} fill="none" stroke={finished ? palette.accentStrong : palette.accent} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" /> : null}
        </Svg>
        {currentLocation ? <View style={styles.locationDot} /> : null}
      </View>
      {live && <LiveMapOverlay status={locationStatus} hasLocation={currentLocation != null} following headingUp={false} onRecenter={() => undefined} onToggleHeading={() => undefined} />}
      {showMapTypeControl && <View style={styles.mapTypeControl} accessibilityRole="radiogroup" accessibilityLabel="Map type">
        {mapTypes.map(([type, label]) => {
          const active = mapType === type;
          return (
            <Pressable
              key={type}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              onPress={() => setMapType(type)}
              style={[styles.mapTypeButton, active && styles.mapTypeButtonActive]}
            >
              <Text style={[styles.mapTypeText, active && styles.mapTypeTextActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>}
    </View>
  );
}

const useStyles = createStyles((palette) => ({
  container: { flex: 1, overflow: 'hidden', borderRadius: radii.lg },
  mapSurface: { flex: 1, overflow: 'hidden', backgroundColor: palette.mapBackground },
  satelliteSurface: { backgroundColor: palette.surfaceMuted },
  terrainSurface: { backgroundColor: palette.mapPark },
  park: { position: 'absolute', width: '38%', height: '45%', top: '8%', left: '7%', borderRadius: 28, backgroundColor: palette.mapPark, transform: [{ rotate: '-18deg' }] },
  parkSecondary: { position: 'absolute', width: '30%', height: '40%', right: '8%', bottom: '5%', borderRadius: 30, backgroundColor: palette.mapPark, transform: [{ rotate: '22deg' }] },
  roadHorizontal: { position: 'absolute', height: 24, width: '130%', left: '-15%', top: '43%', backgroundColor: palette.mapRoad, transform: [{ rotate: '-12deg' }] },
  roadVertical: { position: 'absolute', height: '140%', width: 18, left: '53%', top: '-20%', backgroundColor: palette.mapRoad, transform: [{ rotate: '24deg' }] },
  roadDiagonal: { position: 'absolute', height: 12, width: '130%', left: '-12%', top: '69%', backgroundColor: palette.mapRoad, transform: [{ rotate: '18deg' }] },
  minorRoad: { position: 'absolute', height: 7, width: '130%', left: '-12%', top: '22%', backgroundColor: palette.mapRoad, transform: [{ rotate: '8deg' }] },
  mapLabel: { position: 'absolute', bottom: 18, left: 18, color: palette.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  route: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: '100%', height: '100%' },
  locationDot: { position: 'absolute', width: 16, height: 16, left: '50%', top: '50%', borderRadius: 8, backgroundColor: palette.accent, borderWidth: 3, borderColor: palette.surface },
  mapTypeControl: { position: 'absolute', top: 12, right: 12, flexDirection: 'row', borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, padding: 3 },
  mapTypeButton: { height: 32, paddingHorizontal: 10, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center' },
  mapTypeButtonActive: { backgroundColor: palette.accent },
  mapTypeText: { color: palette.textMuted, fontSize: 12, fontWeight: '700' },
  mapTypeTextActive: { color: palette.surface, fontWeight: '800' },
}));
