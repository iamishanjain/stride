import React from 'react';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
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
};

const useStyles = createStyles((palette) => ({
  wrap: { position: 'relative' },
  label: { position: 'absolute', right: 0, color: palette.textMuted, fontSize: 11, fontWeight: '600' },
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
export function LineChart({ values, color, height = 120, invert = false, topLabel, bottomLabel, accessibilityLabel }: Props) {
  const styles = useStyles();
  const [width, setWidth] = React.useState(0);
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
  return (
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
        </Svg>
      )}
      {topLabel ? <Text style={[styles.label, { top: 0 }]}>{topLabel}</Text> : null}
      {bottomLabel ? <Text style={[styles.label, { bottom: 0 }]}>{bottomLabel}</Text> : null}
    </View>
  );
}
