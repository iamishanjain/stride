import React from 'react';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { Activity } from '../../tracking/types/tracking.types';
import { getActivityType } from '../../tracking/config/activityTypes';
import { Split, formatPace, getElevationStats, smoothAltitudes, summarizeActivity } from '../../tracking/services/ActivityAnalytics';
import { formatSpeedKmh } from '../../tracking/services/PaceCalculator';
import { downsample } from '../../../ui/LineChart';

type StripProps = { activity: Activity; width: number; height: number; text: string; accent: string; unit: number };

/** Elevation profile as a filled area with the gain printed on it. Renders nothing without altitude data. */
export function ElevationStrip({ activity, width, height, text, accent, unit }: StripProps) {
  const profile = React.useMemo(() => {
    if (!activity.points.some((p) => typeof p.altitude === 'number')) return [];
    return downsample(smoothAltitudes(activity.points).filter((v): v is number => v != null), 80);
  }, [activity.points]);
  const stats = React.useMemo(() => getElevationStats(activity.points), [activity.points]);
  if (profile.length < 2) return <View style={{ width, height }} />;
  const min = Math.min(...profile);
  const span = Math.max(Math.max(...profile) - min, 1);
  const top = 20 * unit;
  const y = (v: number) => top + (1 - (v - min) / span) * (height - top - 4 * unit);
  const line = profile.map((v, i) => `${i ? 'L' : 'M'}${((i / (profile.length - 1)) * width).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <Svg width={width} height={height}>
      <Defs><LinearGradient id="elev" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={accent} stopOpacity={0.45} /><Stop offset="1" stopColor={accent} stopOpacity={0} /></LinearGradient></Defs>
      <Path d={`${line} L${width},${height} L0,${height} Z`} fill="url(#elev)" />
      <Path d={line} stroke={accent} strokeWidth={2.2 * unit} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <SvgText x={0} y={12 * unit} fontSize={11 * unit} fontFamily="Inter_700Bold" fill={text}>{`↗ ${Math.round(stats.gain)} m gain`}</SvgText>
    </Svg>
  );
}

const MAX_BARS = 12;

/** Per-kilometre bars (pace for runs, speed for rides): faster is taller, the fastest is highlighted. */
export function SplitsStrip({ activity, width, height, text, accent, unit }: StripProps) {
  const bySpeed = getActivityType(activity.sportType).primaryMetric === 'speed';
  const splits = React.useMemo<Split[]>(() => summarizeActivity(activity).splits.filter((s) => !s.isPartial).slice(0, MAX_BARS), [activity]);
  if (!splits.length) {
    return <View style={{ width, height }}><Svg width={width} height={height}><SvgText x={0} y={14 * unit} fontSize={12 * unit} fontFamily="Inter_600SemiBold" fill={text} opacity={0.7}>Splits appear after the first full kilometre</SvgText></Svg></View>;
  }
  const values = splits.map((s) => (bySpeed ? s.avgSpeedKmh : 1 / s.paceSecondsPerKm));
  const best = values.indexOf(Math.max(...values));
  const maxValue = Math.max(...values);
  const slot = width / splits.length;
  const barWidth = Math.min(slot * 0.62, 26 * unit);
  const labelH = 14 * unit;
  const valueH = 14 * unit;
  const chart = height - labelH - valueH;
  return (
    <Svg width={width} height={height}>
      {splits.map((split, i) => {
        const h = Math.max(4 * unit, (values[i] / maxValue) * chart);
        const x = i * slot + (slot - barWidth) / 2;
        const isBest = i === best && splits.length > 1;
        const value = bySpeed ? formatSpeedKmh(split.avgSpeedKmh / 3.6, 0) : formatPace(split.paceSecondsPerKm);
        return (
          <React.Fragment key={split.index}>
            <Rect x={x} y={valueH + chart - h} width={barWidth} height={h} rx={3 * unit} fill={isBest ? accent : text} opacity={isBest ? 1 : 0.28} />
            <SvgText x={x + barWidth / 2} y={valueH + chart - h - 3 * unit} fontSize={9 * unit} fontFamily="Inter_700Bold" fill={isBest ? accent : text} textAnchor="middle" opacity={isBest ? 1 : 0.8}>{value}</SvgText>
            <SvgText x={x + barWidth / 2} y={height - 2 * unit} fontSize={9 * unit} fontFamily="Inter_600SemiBold" fill={text} textAnchor="middle" opacity={0.7}>{split.label}</SvgText>
          </React.Fragment>
        );
      })}
    </Svg>
  );
}
