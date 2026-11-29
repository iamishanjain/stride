import React from 'react';
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Polyline } from 'react-native-svg';
import { GPSPoint } from '../features/tracking/types/tracking.types';
import { useReducedMotion } from './motion';

const AnimatedPolyline = Animated.createAnimatedComponent(Polyline);

type Props = { points: GPSPoint[]; width: number; height: number; color: string; strokeWidth?: number; animate?: boolean; padding?: number };

/** Normalises a route into a width × height box (equirectangular, aspect preserved). */
export function projectRoute(points: GPSPoint[], width: number, height: number, padding = 8): { path: string; length: number }[] {
  if (points.length < 2) return [];
  const lats = points.map((p) => p.latitude);
  const lons = points.map((p) => p.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const lonScale = Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180));
  const spanX = Math.max((maxLon - minLon) * lonScale, 1e-9);
  const spanY = Math.max(maxLat - minLat, 1e-9);
  const scale = Math.min((width - padding * 2) / spanX, (height - padding * 2) / spanY);
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanY * scale) / 2;
  const segments = new Map<number, string[]>();
  const lengths = new Map<number, number>();
  const last = new Map<number, [number, number]>();
  points.forEach((p) => {
    const x = offsetX + (p.longitude - minLon) * lonScale * scale;
    const y = height - (offsetY + (p.latitude - minLat) * scale);
    const key = p.segmentNumber ?? 0;
    (segments.get(key) ?? segments.set(key, []).get(key)!).push(`${x.toFixed(1)},${y.toFixed(1)}`);
    const prev = last.get(key);
    if (prev) lengths.set(key, (lengths.get(key) ?? 0) + Math.hypot(x - prev[0], y - prev[1]));
    last.set(key, [x, y]);
  });
  return [...segments.entries()].filter(([, pts]) => pts.length > 1).map(([key, pts]) => ({ path: pts.join(' '), length: Math.ceil(lengths.get(key) ?? 0) + 1 }));
}

/** Vector route preview. With `animate` the line draws itself on the UI thread (stroke-dash offset). */
export function RouteThumbnail({ points, width, height, color, strokeWidth = 3, animate = false, padding = 8 }: Props) {
  const reduce = useReducedMotion();
  const segments = React.useMemo(() => projectRoute(points, width, height, padding), [points, width, height, padding]);
  const total = segments.reduce((sum, segment) => sum + segment.length, 0) || 1;
  const progress = useSharedValue(animate && !reduce ? 0 : 1);
  React.useEffect(() => {
    progress.set(animate && !reduce ? withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) }) : 1);
  }, [animate, reduce, progress, points]);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: total * (1 - progress.get()) }));
  return (
    <Svg width={width} height={height}>
      {segments.map((segment, index) => (
        <AnimatedPolyline
          key={index}
          points={segment.path}
          stroke={color}
          strokeWidth={strokeWidth}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={total}
          animatedProps={animatedProps}
        />
      ))}
    </Svg>
  );
}
