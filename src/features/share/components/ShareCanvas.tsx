import React from 'react';
import { Image, View } from 'react-native';
import Svg, { Defs, Line, LinearGradient as SvgGradient, Rect as SvgRect, Stop } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { Activity, GPSPoint } from '../../tracking/types/tracking.types';
import { getActivityType } from '../../tracking/config/activityTypes';
import { Text } from '../../../ui/Text';
import { Movable } from './Movable';
import { PhotoLayer } from './PhotoLayer';
import { RouteOverlay } from './RouteOverlay';
import { ElevationStrip, SplitsStrip } from './Strips';
import { StatsBlock } from './StatsBlock';
import { MapStyleConfig, getMapStyle, MapStyleId } from '../config/mapStyles';
import { Projector, fitProjector } from '../utils/projection';
import { OverlayOptions, buildShareStats } from '../utils/layout';
import { TemplateId, getTemplate } from '../utils/templates';
import { kmMarkers as computeKmMarkers } from '../utils/kmMarkers';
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
  mapStyleId: MapStyleId;
  resetKey: number;
  /** Shown in the map area while the native map loads, or while the user is framing it. */
  mapLayer?: React.ReactNode;
  canvasRef?: React.Ref<React.ComponentRef<typeof View>>;
};

const TEXT = { white: '#FFFFFF', black: '#111113', accent: '#F2530D' } as const;
const ROUTE = { white: '#FFFFFF', black: '#111113', accent: '#F2530D' } as const;
const PAPER = '#F6F2EA';

/** Everything a share image consists of, in canvas units. This view is what `captureRef` snapshots. */
export function ShareCanvas({ template, width, height, activity, routePoints, options, photoUri, backdrop, mapStyleId, resetKey, mapLayer, canvasRef }: Props) {
  const unit = width / 360;
  const tpl = getTemplate(template);
  const style = getMapStyle(mapStyleId);
  const type = getActivityType(activity.sportType);
  const hasRoute = routePoints.length >= 2;
  const drawRoute = options.showRoute && hasRoute && (tpl.mapRect != null || tpl.routeRect != null);
  const mapRect = React.useMemo(() => tpl.mapRect?.(width, height) ?? null, [tpl, width, height]);
  const routeRect = React.useMemo(() => tpl.routeRect?.(width, height) ?? null, [tpl, width, height]);
  const panelTop = tpl.panel ? tpl.panel.top(height) : null;

  const onPanel = tpl.fixedText === 'panel';
  const onPaper = tpl.fixedText === 'poster';
  // Panels follow the map's brightness; the poster is paper; floating text uses the user's colour.
  const panelDark = style.darkBackdrop;
  const textHex = onPanel ? (panelDark ? '#FFFFFF' : '#111113') : onPaper ? (options.textColor === 'accent' ? '#F2530D' : '#111113') : TEXT[options.textColor];
  const accentHex = '#F2530D';

  const routeColorHex = options.routeColor === 'speed' ? ROUTE.accent : ROUTE[options.routeColor];
  const speedColors = options.routeColor === 'speed' || (type.speedColoredRoute && options.routeColor === 'accent');

  const backdropProject = backdrop?.project ?? null;
  const project: Projector = (() => {
    if (mapRect && backdropProject) return backdropProject;
    const fit = (box: { width: number; height: number }) => fitProjector(routePoints, box.width, box.height, { padding: 28 * unit });
    if (routeRect) return fit(tpl.id === 'route' || tpl.id === 'photo' ? { width, height: height - (options.showStats ? 150 * unit : 0) } : routeRect);
    if (mapRect) return fit(mapRect);
    return () => ({ x: 0, y: 0 });
  })();

  const markers = React.useMemo(() => (options.kmLabels ? computeKmMarkers(activity) : null), [options.kmLabels, activity]);
  const stats = options.showStats ? buildShareStats(activity, options.statSet) : null;
  const hasAltitude = activity.points.some((p) => typeof p.altitude === 'number');
  const elevation = options.showElevation && !tpl.panel && hasAltitude ? `↗ ${Math.round(getElevationStats(activity.points).gain)} m elevation gain` : null;
  const date = options.showDate ? new Date(activity.startedAt).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : null;
  const title = options.showTitle ? activityTitle(activity) : null;
  const hasText = Boolean(title || date || stats || elevation);

  const overlay = (rect: { width: number; height: number }, halo: boolean) => (
    <RouteOverlay points={routePoints} project={project} width={rect.width} height={rect.height} color={routeColorHex} strokeWidth={options.routeWidth * unit}
      speedColors={speedColors} halo={halo} routeStyle={options.routeStyle} markers={options.markers} kmMarkers={markers} unit={unit} />
  );

  const bg = tpl.background === 'transparent' ? 'transparent' : tpl.background === 'paper' ? PAPER : tpl.background === 'map' ? style.preview.from : '#2A2A2E';

  return (
    <View ref={canvasRef} collapsable={false} style={{ width, height, overflow: 'hidden', backgroundColor: bg }}>
      {tpl.background === 'gradient' && (
        <LinearGradient colors={['#FF8A3D', '#F2530D', '#B8330A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', left: 0, top: 0, width, height }} />
      )}

      {tpl.background === 'photo' && (photoUri
        ? <PhotoLayer uri={photoUri} width={width} height={height} resetKey={resetKey} />
        : <View style={{ width, height, backgroundColor: '#2A2A2E' }} />)}
      {tpl.background === 'photo' && options.scrim > 0 && (
        <>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height, backgroundColor: `rgba(0,0,0,${options.scrim * 0.6})` }} />
          <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0)', `rgba(0,0,0,${Math.min(0.75, options.scrim * 2)})`]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: height * 0.5 }} />
        </>
      )}

      {mapRect && (
        <View style={{ position: 'absolute', left: mapRect.x, top: mapRect.y, width: mapRect.width, height: mapRect.height, overflow: 'hidden', borderRadius: tpl.mapRadius * unit, backgroundColor: style.preview.from }}>
          {backdrop?.imageUri
            ? <Image source={{ uri: backdrop.imageUri }} style={{ width: mapRect.width, height: mapRect.height }} />
            : backdrop || !mapLayer ? <Schematic width={mapRect.width} height={mapRect.height} style={style} /> : null}
          {!backdrop?.imageUri && !backdrop && mapLayer}
          {drawRoute && backdrop && overlay(mapRect, true)}
        </View>
      )}

      {routeRect && drawRoute && (
        tpl.movable
          ? <Movable resetKey={resetKey} style={{ position: 'absolute', left: routeRect.x, top: routeRect.y, width: routeRect.width, height: routeRect.height }}>{overlay(routeRect, tpl.id !== 'route' || options.routeColor === 'white')}</Movable>
          : <View style={{ position: 'absolute', left: routeRect.x, top: routeRect.y, width: routeRect.width, height: routeRect.height }}>{overlay(routeRect, false)}</View>
      )}

      {/* Map card: the text block sits above the map. */}
      {tpl.fixedText === 'top' && hasText && (
        <View style={{ position: 'absolute', left: 24 * unit, right: 24 * unit, top: 40 * unit }}>
          <StatsBlock title={title} date={date} stats={stats} elevation={elevation} color="#FFFFFF" unit={unit} />
        </View>
      )}

      {/* Panel layouts: a solid band under the map with the numbers and a chart. */}
      {panelTop != null && (
        <View style={{ position: 'absolute', left: 0, right: 0, top: panelTop, bottom: 0, backgroundColor: panelDark ? '#161618' : '#FFFFFF', paddingHorizontal: 20 * unit, paddingTop: 14 * unit, paddingBottom: 36 * unit }}>
          {(title || date) && <StatsBlock title={title} date={date} stats={null} elevation={null} color={textHex} unit={unit * 0.78} shadow={false} />}
          {stats && (
            <View style={{ marginTop: 6 * unit }}><StatsBlock title={null} date={null} stats={stats} elevation={null} color={textHex} unit={unit * 0.9} shadow={false} /></View>
          )}
          <View style={{ flex: 1, marginTop: 10 * unit }}>
            {tpl.panel?.strip === 'elevation'
              ? <ElevationStrip activity={activity} width={width - 40 * unit} height={Math.max(40, height - panelTop - 150 * unit)} text={textHex} accent={accentHex} unit={unit} />
              : <SplitsStrip activity={activity} width={width - 40 * unit} height={Math.max(40, height - panelTop - 150 * unit)} text={textHex} accent={accentHex} unit={unit} />}
          </View>
        </View>
      )}

      {/* Poster: centred title above the route, stats below. */}
      {onPaper && hasText && (
        <>
          <View style={{ position: 'absolute', left: 24 * unit, right: 24 * unit, top: 36 * unit }}>
            <StatsBlock title={title} date={date} stats={null} elevation={null} color={textHex} unit={unit} align="center" shadow={false} />
          </View>
          <View style={{ position: 'absolute', left: 24 * unit, right: 24 * unit, bottom: 56 * unit }}>
            <StatsBlock title={null} date={null} stats={stats} elevation={elevation} color={textHex} unit={unit} align="center" shadow={false} />
          </View>
        </>
      )}

      {/* Everything else floats and can be moved. */}
      {tpl.fixedText == null && hasText && (
        <Movable resetKey={resetKey} style={tpl.id === 'stats' ? { position: 'absolute', left: 24 * unit, right: 24 * unit, top: 0, bottom: 0, justifyContent: 'center' } : { position: 'absolute', left: 24 * unit, right: 24 * unit, bottom: 56 * unit }}>
          <StatsBlock title={title} date={date} stats={stats} elevation={elevation} color={tpl.id === 'stats' && options.textColor === 'accent' ? '#FFFFFF' : textHex} unit={unit} align={tpl.id === 'stats' ? 'center' : 'left'} layout={tpl.id === 'stats' ? 'column' : 'row'} />
        </Movable>
      )}

      {options.showWatermark && (
        <View pointerEvents="none" style={{ position: 'absolute', right: 20 * unit, bottom: 20 * unit }}>
          <Text style={{ color: onPanel ? textHex : onPaper ? '#111113' : '#FFFFFF', opacity: 0.9, fontSize: 13 * unit, fontWeight: '800', letterSpacing: 2.5 * unit, textShadowColor: onPanel || onPaper ? 'transparent' : 'rgba(0,0,0,0.3)', textShadowRadius: 4 * unit }}>
            STRIDE
          </Text>
        </View>
      )}
    </View>
  );
}

/** Stylised map stand-in (web, or when the native snapshot failed), tinted like the chosen style. */
function Schematic({ width, height, style }: { width: number; height: number; style: MapStyleConfig }) {
  const lines = [0.12, 0.31, 0.5, 0.69, 0.88];
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }}>
      <Defs>
        <SvgGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={style.preview.from} />
          <Stop offset="1" stopColor={style.preview.to} />
        </SvgGradient>
      </Defs>
      <SvgRect width={width} height={height} fill="url(#g)" />
      {lines.map((p) => <Line key={`h${p}`} x1={0} x2={width} y1={height * p} y2={height * (p + 0.06)} stroke={style.preview.road} strokeWidth={width * 0.018} />)}
      {lines.map((p) => <Line key={`v${p}`} y1={0} y2={height} x1={width * p} x2={width * (p - 0.05)} stroke={style.preview.road} strokeWidth={width * 0.014} />)}
    </Svg>
  );
}
