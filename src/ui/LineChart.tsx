import React from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import { tap } from './motion';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { createStyles } from './theme';
import { Text } from './Text';

type Props = {
  values: number[];
  color: string;
  height?: number;
  /** Lower values plot higher (pace: faster = smaller number = higher line). */
  invert?: boolean;
  /** Axis labels for the max and min of the series, already formatted. */
  topLabel?: string;
  bottomLabel?: string;
  accessibilityLabel: string;
  /** Drag along the chart to read a value: tooltip text for a data point, shown with a haptic tick as it changes. */
  scrubLabel?: (value: number, index: number) => string;
  scrubColor?: string;
};

const useStyles = createStyles((palette) => ({
  wrap: { position: 'relative' },
  label: { position: 'absolute', right: 0, color: palette.textMuted, fontSize: 11, fontWeight: '600' },
  tip: { position: 'absolute', top: -26, width: 88, minHeight: 22, borderRadius: 11, backgroundColor: palette.text, alignItems: 'center', justifyContent: 'center' },
  tipText: { color: palette.canvas, fontSize: 12, fontWeight: '700' },
}));

/** Reduces a series to at most `max` points by averaging buckets. */
export function downsample(values: number[], max: number): number[] {
  if (values.length <= max) return values;
  const size = values.length / max;
  return Array.from({ length: max }, (_, index) => {
    const slice = values.slice(Math.floor(index * size), Math.max(Math.floor(index * size) + 1, Math.floor((index + 1) * size)));
    return slice.reduce((sum, value) => sum + value, 0) / slice.length;
  });
}

/** Moving average with a centred window, so noisy per-fix values read as a trend. */
export function smooth(values: number[], radius: number): number[] {
  return values.map((_, index) => {
    const from = Math.max(0, index - radius);
    const to = Math.min(values.length - 1, index + radius);
    let sum = 0;
    for (let cursor = from; cursor <= to; cursor += 1) sum += values[cursor];
    return sum / (to - from + 1);
  });
}

/** Filled line chart (area under the line fades out). Pure SVG, no animation, cheap to render. */
export function LineChart({ values, color, height = 120, invert = false, topLabel, bottomLabel, accessibilityLabel, scrubLabel, scrubColor }: Props) {
  const styles = useStyles();
  const [width, setWidth] = React.useState(0);
  const [scrub, setScrub] = React.useState<number | null>(null);
  const lastIndex = React.useRef(-1);
  const count = values.length;
  const moveTo = React.useCallback((x: number | null) => {
    if (x == null || width <= 0 || count < 2) { lastIndex.current = -1; setScrub(null); return; }
    const index = Math.min(count - 1, Math.max(0, Math.round((x / width) * (count - 1))));
    if (index !== lastIndex.current) { lastIndex.current = index; setScrub(index); tap(); }
  }, [width, count]);
  const pan = usePanGesture({
    enabled: scrubLabel != null,
    activeOffsetX: [-6, 6],
    onActivate: (event) => { 'worklet'; runOnJS(moveTo)(event.x); },
    onUpdate: (event) => { 'worklet'; runOnJS(moveTo)(event.x); },
    onDeactivate: () => { 'worklet'; runOnJS(moveTo)(null); },
  });
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, 1e-9);
  const pad = 6;
  const y = (value: number) => {
    const ratio = (value - min) / span;
    return pad + (invert ? ratio : 1 - ratio) * (height - pad * 2);
  };
  const points = values.map((value, index) => [width * (values.length === 1 ? 0.5 : index / (values.length - 1)), y(value)] as const);
  const line = points.map(([x, py], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${py.toFixed(1)}`).join(' ');
  const area = points.length ? `${line} L${width},${height} L0,${height} Z` : '';
  const scrubPoint = scrub != null ? points[scrub] : null;
  const chart = (
    <View style={styles.wrap} onLayout={(event) => setWidth(event.nativeEvent.layout.width)} accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
      {width > 0 && values.length > 1 && (
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={0.28} />
              <Stop offset="1" stopColor={color} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d={area} fill="url(#fill)" />
          <Path d={line} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          {scrubPoint && <Line x1={scrubPoint[0]} x2={scrubPoint[0]} y1={0} y2={height} stroke={scrubColor ?? color} strokeWidth={1.5} strokeOpacity={0.6} />}
          {scrubPoint && <Circle cx={scrubPoint[0]} cy={scrubPoint[1]} r={5} fill={scrubColor ?? color} stroke="#FFFFFF" strokeWidth={2} />}
        </Svg>
      )}
      {scrub != null && scrubLabel && scrubPoint && (
        <View pointerEvents="none" style={[styles.tip, { left: Math.min(Math.max(scrubPoint[0] - 44, 0), Math.max(0, width - 88)) }]}>
          <Text style={styles.tipText}>{scrubLabel(values[scrub], scrub)}</Text>
        </View>
      )}
      {topLabel ? <Text style={[styles.label, { top: 0 }]}>{topLabel}</Text> : null}
      {bottomLabel ? <Text style={[styles.label, { bottom: 0 }]}>{bottomLabel}</Text> : null}
    </View>
  );
  return scrubLabel ? <GestureDetector gesture={pan}>{chart}</GestureDetector> : chart;
}
