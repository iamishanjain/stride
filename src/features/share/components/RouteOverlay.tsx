import React from 'react';
import Svg, { Circle, G, Line, Path, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { GPSPoint } from '../../tracking/types/tracking.types';
import { colorRouteBySpeed } from '../../tracking/services/RouteColoring';
import { Projector } from '../utils/projection';
import { KmMarker } from '../utils/kmMarkers';
import { OverlayOptions } from '../utils/layout';

type Props = {
  points: GPSPoint[];
  project: Projector;
  width: number;
  height: number;
  color: string;
  strokeWidth: number;
  /** Colour by speed (rides). Falls back to `color` when false. */
  speedColors: boolean;
  /** Dark underlay so a white route stays readable on a light photo or map. */
  halo?: boolean;
  routeStyle?: OverlayOptions['routeStyle'];
  markers?: OverlayOptions['markers'];
  kmMarkers?: KmMarker[] | null;
  /** Canvas width / 360, for marker and label sizes. */
  unit?: number;
};

const toPoints = (coords: { latitude: number; longitude: number }[], project: Projector) =>
  coords.map((c) => { const p = project(c); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(' ');

function Flag({ x, y, color, size }: { x: number; y: number; color: string; size: number }) {
  return (
    <G>
      <Line x1={x} y1={y} x2={x} y2={y - size * 2.2} stroke="#FFFFFF" strokeWidth={size * 0.28} strokeLinecap="round" />
      <Path d={`M${x} ${y - size * 2.2} L${x + size * 1.5} ${y - size * 1.7} L${x} ${y - size * 1.1} Z`} fill={color} stroke="#FFFFFF" strokeWidth={size * 0.18} strokeLinejoin="round" />
    </G>
  );
}

/** The route drawn at `project`ed positions: solid or neon, speed-coloured when asked, with markers and km labels. */
export function RouteOverlay({ points, project, width, height, color, strokeWidth, speedColors, halo = true, routeStyle = 'solid', markers = 'dots', kmMarkers = null, unit = 1 }: Props) {
  const segments = React.useMemo(() => {
    if (speedColors) return colorRouteBySpeed(points).map((s) => ({ path: toPoints(s.coordinates, project), color: s.color }));
    const bySegment = new Map<number, GPSPoint[]>();
    points.forEach((p) => (bySegment.get(p.segmentNumber ?? 0) ?? bySegment.set(p.segmentNumber ?? 0, []).get(p.segmentNumber ?? 0)!).push(p));
    return [...bySegment.values()].filter((s) => s.length > 1).map((s) => ({ path: toPoints(s, project), color }));
  }, [points, project, speedColors, color]);

  const start = project(points[0]);
  const end = project(points[points.length - 1]);
  const neon = routeStyle === 'neon';
  const dot = strokeWidth + 2;
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }}>
      {neon && segments.flatMap((s, i) => [
        <Polyline key={`g1${i}`} points={s.path} stroke={s.color} strokeOpacity={0.14} strokeWidth={strokeWidth * 5} fill="none" strokeLinecap="round" strokeLinejoin="round" />,
        <Polyline key={`g2${i}`} points={s.path} stroke={s.color} strokeOpacity={0.3} strokeWidth={strokeWidth * 2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />,
      ])}
      {halo && !neon && segments.map((s, i) => (
        <Polyline key={`h${i}`} points={s.path} stroke="rgba(0,0,0,0.35)" strokeWidth={strokeWidth + 3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {segments.map((s, i) => (
        <Polyline key={i} points={s.path} stroke={s.color} strokeWidth={strokeWidth} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {neon && segments.map((s, i) => (
        <Polyline key={`c${i}`} points={s.path} stroke="#FFFFFF" strokeOpacity={0.9} strokeWidth={Math.max(1, strokeWidth * 0.35)} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {kmMarkers?.map((m) => {
        const p = project(m);
        const label = `${m.km} · ${m.value}`;
        const w = (label.length * 6.2 + 12) * unit;
        const h = 18 * unit;
        return (
          <G key={m.km}>
            <Rect x={p.x - w / 2} y={p.y - h / 2} width={w} height={h} rx={h / 2} fill="#111113" fillOpacity={0.82} stroke="#FFFFFF" strokeWidth={1 * unit} />
            <SvgText x={p.x} y={p.y + 4 * unit} fontSize={11 * unit} fontFamily="Inter_700Bold" fill="#FFFFFF" textAnchor="middle">{label}</SvgText>
          </G>
        );
      })}
      {markers === 'dots' && (
        <>
          <Circle cx={start.x} cy={start.y} r={dot} fill="#FFFFFF" stroke="rgba(0,0,0,0.35)" strokeWidth={1.5} />
          <Circle cx={end.x} cy={end.y} r={dot} fill={color === '#FFFFFF' ? '#F2530D' : color} stroke="#FFFFFF" strokeWidth={2} />
        </>
      )}
      {markers === 'flags' && (
        <>
          <Flag x={start.x} y={start.y} color="#1F9254" size={strokeWidth * 2.2} />
          <Flag x={end.x} y={end.y} color="#F2530D" size={strokeWidth * 2.2} />
        </>
      )}
    </Svg>
  );
}
