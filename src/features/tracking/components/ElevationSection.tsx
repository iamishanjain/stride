import React from 'react';
import { View } from 'react-native';
import { Activity } from '../types/tracking.types';
import { getElevationStats, smoothAltitudes } from '../services/ActivityAnalytics';
import { createStyles, radii, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { downsample, LineChart } from '../../../ui/LineChart';

const useStyles = createStyles((palette) => ({
  section: { backgroundColor: palette.surface, borderRadius: radii.lg, padding: 20, marginHorizontal: 20, marginTop: 16, borderWidth: 1, borderColor: palette.line },
  title: { color: palette.text, fontSize: 20, fontWeight: '700', letterSpacing: -0.3, marginBottom: 16 },
  row: { flexDirection: 'row', marginTop: 16 },
  cell: { flex: 1 },
  value: { color: palette.text, fontSize: 20, fontWeight: '700' },
  label: { color: palette.textMuted, fontSize: 12, fontWeight: '500', marginTop: 2 },
}));

/** Elevation profile. Hidden for activities without altitude data. */
export function ElevationSection({ activity }: { activity: Activity }) {
  const styles = useStyles();
  const { palette } = useTheme();
  const profile = React.useMemo(() => {
    if (!activity.points.some((point) => typeof point.altitude === 'number')) return [];
    return downsample(smoothAltitudes(activity.points).filter((value): value is number => value != null), 90);
  }, [activity.points]);
  const stats = React.useMemo(() => getElevationStats(activity.points), [activity.points]);
  if (profile.length < 2) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.title}>Elevation</Text>
      <LineChart
        values={profile}
        color={palette.success}
        height={110}
        topLabel={`${Math.round(stats.max)} m`}
        bottomLabel={`${Math.round(stats.min)} m`}
        scrubLabel={(metres) => `${Math.round(metres)} m`}
        accessibilityLabel={`Elevation profile from ${Math.round(stats.min)} to ${Math.round(stats.max)} metres`}
      />
      <View style={styles.row}>
        <View style={styles.cell}><Text style={styles.value}>{Math.round(stats.gain)} m</Text><Text style={styles.label}>Gain</Text></View>
        <View style={styles.cell}><Text style={styles.value}>{Math.round(stats.loss)} m</Text><Text style={styles.label}>Loss</Text></View>
        <View style={styles.cell}><Text style={styles.value}>{Math.round(stats.max)} m</Text><Text style={styles.label}>Highest</Text></View>
      </View>
    </View>
  );
}
