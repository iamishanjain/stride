import React from 'react';
import { View } from 'react-native';
import { Split } from '../services/ActivityAnalytics';
import { PrimaryMetric } from '../config/activityTypes';
import { useUnits } from '../../settings/useUnits';
import { createStyles, radii } from '../../../ui/theme';
import { Text } from '../../../ui/Text';

const useStyles = createStyles((palette) => ({
  section: { backgroundColor: palette.surface, borderRadius: radii.lg, padding: 20, marginHorizontal: 20, marginTop: 16, borderWidth: 1, borderColor: palette.line },
  title: { color: palette.text, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  header: { flexDirection: 'row', marginTop: 16, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: palette.line },
  headerText: { color: palette.textMuted, fontSize: 12, fontWeight: '600' },
  row: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 12 },
  km: { width: 36, color: palette.textMuted, fontSize: 14, fontWeight: '600' },
  barArea: { flex: 1, height: 22, justifyContent: 'center' },
  bar: { height: 22, borderRadius: 4, backgroundColor: palette.textMuted, opacity: 0.28 },
  barBest: { backgroundColor: palette.accent, opacity: 1 },
  value: { width: 64, textAlign: 'right', color: palette.text, fontSize: 14, fontWeight: '700' },
  valueBest: { color: palette.accent },
  elev: { width: 48, textAlign: 'right', color: palette.textMuted, fontSize: 13 },
}));

/** Splits with bar length relative to the other splits; the fastest one is highlighted. */
export function SplitsSection({ splits, metric = 'pace' }: { splits: Split[]; metric?: PrimaryMetric }) {
  const styles = useStyles();
  const units = useUnits();
  if (!splits.length) return null;
  const bySpeed = metric === 'speed';
  // Faster is always the longer bar (pace and speed alike), and "best" is the fastest non-partial split.
  const values = splits.map((split) => (bySpeed ? split.avgSpeedKmh : split.paceSecondsPerKm));
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const ratio = (value: number) => (bySpeed ? value / maxValue : minValue / value);
  const bestIndex = splits.reduce((best, split, index) => {
    if (split.isPartial) return best;
    return best === -1 || (bySpeed ? values[index] > values[best] : values[index] < values[best]) ? index : best;
  }, -1);
  return (
    <View style={styles.section}>
      <Text style={styles.title}>Splits</Text>
      <View style={styles.header}>
        <Text style={[styles.headerText, { width: 36 }]}>{units.sys === 'imperial' ? 'MI' : 'KM'}</Text>
        <Text style={[styles.headerText, { flex: 1 }]}>{bySpeed ? 'Speed' : 'Pace'}</Text>
        <Text style={[styles.headerText, { width: 64, textAlign: 'right' }]}>{bySpeed ? units.speedUnit : `min${units.paceUnit}`}</Text>
        <Text style={[styles.headerText, { width: 48, textAlign: 'right' }]}>Elev</Text>
      </View>
      {splits.map((split, index) => {
        const best = index === bestIndex && splits.filter((item) => !item.isPartial).length > 1;
        return (
          <View key={split.index} style={styles.row} accessibilityLabel={`Split ${split.label}, ${bySpeed ? units.speed(split.avgSpeedKmh / 3.6) + ' ' + units.speedUnit : units.pace(split.paceSecondsPerKm) + ' ' + units.paceUnit}${best ? ', fastest' : ''}`}>
            <Text style={styles.km}>{split.label}</Text>
            <View style={styles.barArea}>
              <View style={[styles.bar, best && styles.barBest, { width: `${Math.max(12, ratio(values[index]) * 100)}%` }]} />
            </View>
            <Text style={[styles.value, best && styles.valueBest]}>{bySpeed ? units.speed(split.avgSpeedKmh / 3.6) : units.pace(split.paceSecondsPerKm)}</Text>
            <Text style={styles.elev}>{Math.round(split.elevationGainMeters)} m</Text>
          </View>
        );
      })}
    </View>
  );
}
