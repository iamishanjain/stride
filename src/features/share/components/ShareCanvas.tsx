import React from 'react';
import { Image, View } from 'react-native';
import Svg, { Defs, Line, LinearGradient as SvgGradient, Rect, Stop } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { Activity, GPSPoint } from '../../tracking/types/tracking.types';
import { getActivityType } from '../../tracking/config/activityTypes';
import { Text } from '../../../ui/Text';
import { darkPalette, lightPalette } from '../../../ui/theme';
import { Movable } from './Movable';
import { PhotoLayer } from './PhotoLayer';
import { RouteOverlay } from './RouteOverlay';
import { StatsBlock } from './StatsBlock';
import { Projector, fitProjector } from '../utils/projection';
import { OverlayOptions, TemplateId, buildShareStats } from '../utils/layout';
import { activityTitle } from '../../tracking/services/ActivityFormat';
import { getElevationStats } from '../../tracking/services/ActivityAnalytics';

export type Backdrop = { imageUri: string | null; project: Projector };

type Props = {
  template: TemplateId;
  width: number;
  height: number;
  activity: Activity;
  /** Simplified route used for drawing. */
  routePoints: GPSPoint[];
  options: OverlayOptions;
  photoUri: string | null;
  backdrop: Backdrop | null;
  mapDark: boolean;
  resetKey: number;
  /** Shown while the native map is still loading (the live map view that is about to be snapshotted). */
  mapLayer?: React.ReactNode;
  canvasRef?: React.Ref<React.ComponentRef<typeof View>>;
};

const TEXT = { white: '#FFFFFF', black: '#111113', accent: '#F2530D' } as const;
const ROUTE = { white: '#FFFFFF', black: '#111113', accent: '#F2530D' } as const;

/** Everything a share image consists of, in canvas units. This view is what `captureRef` snapshots. */
export function ShareCanvas({ template, width, height, activity, routePoints, options, photoUri, backdrop, mapDark, resetKey, mapLayer, canvasRef }: Props) {
  const unit = width / 360;
  const type = getActivityType(activity.sportType);
  const hasRoute = routePoints.length >= 2;
  const isMap = template === 'map';
  const drawRoute = options.showRoute && hasRoute && template !== 'stats';
  const palette = mapDark ? darkPalette : lightPalette;
  const textColor = TEXT[options.textColor];

  // The map backdrop dictates where the route sits; every other template fits it into a free area.
  const project = React.useMemo<Projector>(
    () => (isMap && backdrop ? backdrop.project : hasRoute ? fitProjector(routePoints, width, height, { padding: 40 * unit, bottomInset: options.showStats ? 150 * unit : 40 * unit, topInset: 20 * unit }) : () => ({ x: 0, y: 0 })),
    [isMap, backdrop, hasRoute, routePoints, width, height, unit, options.showStats],
  );

  const stats = options.showStats ? buildShareStats(activity, options.statSet) : null;
  const elevation = options.showElevation ? `↗ ${Math.round(getElevationStats(activity.points).gain)} m elevation gain` : null;
  const routeColorHex = options.routeColor === 'speed' ? ROUTE.accent : ROUTE[options.routeColor];
  const speedColors = options.routeColor === 'speed' || (type.speedColoredRoute && options.routeColor === 'accent');
  const date = options.showDate
    ? new Date(activity.startedAt).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
    : null;
  const title = options.showTitle ? activityTitle(activity) : null;
  const hasText = Boolean(title || date || stats || elevation);

  return (
    <View ref={canvasRef} collapsable={false} style={{ width, height, overflow: 'hidden', backgroundColor: template === 'route' ? 'transparent' : palette.mapBackground }}>
      {template === 'map' && (backdrop?.imageUri
        ? <Image source={{ uri: backdrop.imageUri }} style={{ width, height }} />
        : backdrop || !mapLayer
          ? <Schematic width={width} height={height} dark={mapDark} />
          : mapLayer)}

      {template === 'photo' && photoUri && <PhotoLayer uri={photoUri} width={width} height={height} resetKey={resetKey} />}
      {template === 'photo' && !photoUri && <View style={{ width, height, backgroundColor: '#2A2A2E' }} />}
      {template === 'photo' && options.scrim > 0 && (
        <>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height, backgroundColor: `rgba(0,0,0,${options.scrim * 0.6})` }} />
          <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0)', `rgba(0,0,0,${Math.min(0.75, options.scrim * 2)})`]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: height * 0.5 }} />
        </>
      )}

      {template === 'stats' && (
        <LinearGradient colors={['#FF8A3D', '#F2530D', '#B8330A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', left: 0, top: 0, width, height }} />
      )}

      {drawRoute && (
        isMap
          ? <RouteOverlay points={routePoints} project={project} width={width} height={height} color={routeColorHex} strokeWidth={options.routeWidth * unit} speedColors={speedColors} halo />
          : (
            <Movable resetKey={resetKey} style={{ position: 'absolute', left: 0, top: 0, width, height }}>
              <RouteOverlay points={routePoints} project={project} width={width} height={height} color={routeColorHex} strokeWidth={options.routeWidth * unit} speedColors={speedColors} halo={template !== 'route' || options.routeColor === 'white'} />
            </Movable>
          )
      )}

      {hasText && (
        <Movable resetKey={resetKey} style={template === 'stats' ? { position: 'absolute', left: 24 * unit, right: 24 * unit, top: 0, bottom: 0, justifyContent: 'center' } : { position: 'absolute', left: 24 * unit, right: 24 * unit, bottom: 56 * unit }}>
          <StatsBlock title={title} date={date} stats={stats} elevation={elevation} color={template === 'stats' && options.textColor === 'accent' ? '#FFFFFF' : textColor} unit={unit} align={template === 'stats' ? 'center' : 'left'} layout={template === 'stats' ? 'column' : 'row'} />
        </Movable>
      )}

      {options.showWatermark && (
        <View pointerEvents="none" style={{ position: 'absolute', right: 20 * unit, bottom: 20 * unit }}>
          <Text style={{ color: template === 'map' && options.textColor === 'black' ? '#111113' : '#FFFFFF', opacity: 0.9, fontSize: 13 * unit, fontWeight: '800', letterSpacing: 2.5 * unit, textShadowColor: 'rgba(0,0,0,0.3)', textShadowRadius: 4 * unit }}>
            STRIDE
          </Text>
        </View>
      )}
    </View>
  );
}

/** Stylised map stand-in (web, or when the native snapshot failed): soft blocks and street lines. */
function Schematic({ width, height, dark }: { width: number; height: number; dark: boolean }) {
  const palette = dark ? darkPalette : lightPalette;
  const lines = [0.12, 0.31, 0.5, 0.69, 0.88];
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }}>
      <Defs>
        <SvgGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={palette.mapBackground} />
          <Stop offset="1" stopColor={palette.mapPark} />
        </SvgGradient>
      </Defs>
      <Rect width={width} height={height} fill="url(#g)" />
      {lines.map((p) => <Line key={`h${p}`} x1={0} x2={width} y1={height * p} y2={height * (p + 0.06)} stroke={palette.mapRoad} strokeWidth={width * 0.018} />)}
      {lines.map((p) => <Line key={`v${p}`} y1={0} y2={height} x1={width * p} x2={width * (p - 0.05)} stroke={palette.mapRoad} strokeWidth={width * 0.014} />)}
    </Svg>
  );
}
