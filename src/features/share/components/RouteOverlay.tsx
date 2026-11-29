import React from 'react';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { GPSPoint } from '../../tracking/types/tracking.types';
import { colorRouteBySpeed } from '../../tracking/services/RouteColoring';
import { Projector } from '../utils/projection';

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
};

const toPoints = (coords: { latitude: number; longitude: number }[], project: Projector) =>
  coords.map((c) => { const p = project(c); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(' ');

/** The route drawn at `project`ed positions, with start and finish markers. */
export function RouteOverlay({ points, project, width, height, color, strokeWidth, speedColors, halo = true }: Props) {
  const segments = React.useMemo(() => {
    if (speedColors) return colorRouteBySpeed(points).map((s) => ({ path: toPoints(s.coordinates, project), color: s.color }));
    const bySegment = new Map<number, GPSPoint[]>();
    points.forEach((p) => (bySegment.get(p.segmentNumber ?? 0) ?? bySegment.set(p.segmentNumber ?? 0, []).get(p.segmentNumber ?? 0)!).push(p));
    return [...bySegment.values()].filter((s) => s.length > 1).map((s) => ({ path: toPoints(s, project), color }));
  }, [points, project, speedColors, color]);

  const start = project(points[0]);
  const end = project(points[points.length - 1]);
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }}>
      {halo && segments.map((s, i) => (
        <Polyline key={`h${i}`} points={s.path} stroke="rgba(0,0,0,0.35)" strokeWidth={strokeWidth + 3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {segments.map((s, i) => (
        <Polyline key={i} points={s.path} stroke={s.color} strokeWidth={strokeWidth} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      ))}
      <Circle cx={start.x} cy={start.y} r={strokeWidth + 2} fill="#FFFFFF" stroke="rgba(0,0,0,0.35)" strokeWidth={1.5} />
      <Circle cx={end.x} cy={end.y} r={strokeWidth + 2} fill={color === '#FFFFFF' ? '#F2530D' : color} stroke="#FFFFFF" strokeWidth={2} />
    </Svg>
  );
}
